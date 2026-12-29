"""CPU only. Held-out evaluation manifests are never loaded here."""

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
from common import DATA, kept, read, sha, verify
from models import Net
from policy import estimates, summarize, utility
from targets import WIDTHS, supervision
from torch.nn import functional as F


def get_rows(progress):
    tr = kept()
    if progress != "old":
        a, b = (
            [int(v) for v in progress.split(",")]
            if progress != "full"
            else (2112, 1128)
        )
        tr += read(DATA / "grow.jsonl")[:a] + read(DATA / "contrast.jsonl")[:b]
        if progress == "full":
            tr += read(DATA / "extension.jsonl")
            assert len(tr) == 4976
    dev = read(DATA / "dev.jsonl")
    verify(tr, True)
    verify(tr + dev)
    assert len(tr) <= 5000
    return tr, dev


class Batches:
    def __init__(self, rows, old, build, wait_cut, absent=False, reject_parts=False):
        self.rows = rows
        self.audio = {}
        self.x = []
        self.y = []
        self.before = []
        seen = set()
        for r in rows:
            folder = old if r["id"].startswith(("more", "train")) else build
            with np.load(
                folder / "cache" / (r["id"] + ".npz"), allow_pickle=False
            ) as f:
                x = f["x"]
                assert len(x) % 8 == 0
                n = int(f["before"]) // 8
                samples = (
                    int(f["samples"])
                    if "samples" in f
                    else ((n - 1) * 0.32 + 0.64) * 16000
                )
                tag = str(f["sha256"])
                self.audio[r["id"]] = tag
                assert tag not in seen
                seen.add(tag)
            self.before.append(n)
            self.x.append(torch.from_numpy(x))
            self.y.append(
                torch.from_numpy(
                    supervision(r, len(x), samples, wait_cut, absent, reject_parts)
                )
            )
        self.length = torch.tensor([len(x) // 8 for x in self.x])

    def stats(self):
        # Only training inputs set normalization. Sum small batches in double precision.
        a = torch.zeros(512, dtype=torch.float64)
        b = a.clone()
        for x in self.x:
            a += x.sum(0)
            b += (x * x).sum(0)
        n = int(self.length.sum() * 8)
        mean = a / n
        var = b / n - mean**2
        return mean.float().numpy(), (
            1 / (0.05 + var.clamp_min(0).sqrt())
        ).float().numpy()

    def iterate(self, sz, train):
        ids = torch.arange(len(self.x))
        if train:
            ids = (self.length + torch.rand(len(ids)) * 7).argsort()
        parts = ids.split(sz)
        order = torch.randperm(len(parts)) if train else range(len(parts))
        for i in order:
            idx = parts[i].tolist()
            x = torch.nn.utils.rnn.pad_sequence(
                [self.x[j] for j in idx], batch_first=True
            )
            y = torch.nn.utils.rnn.pad_sequence(
                [self.y[j] for j in idx], batch_first=True, padding_value=-1
            )
            yield idx, x, y, self.length[idx]


def duration_weights(length, rows):
    """Reweight positives and negatives towards a common duration histogram.
    Estimate once on training examples only. No duration input at inference.
    """
    buckets = (length // 4).clamp_max(6)
    overall = torch.bincount(buckets)
    outside = torch.tensor([r["target"] is None for r in rows])
    weights = torch.ones(len(rows))
    for mask in (outside, ~outside):
        histogram = torch.bincount(buckets[mask], minlength=len(overall))
        ratio = (overall + 2) * mask.float().mean() / (histogram + 1)
        selected = ratio[buckets[mask]].clamp(0.33, 4.0)
        weights[mask] = selected / selected.mean()
    return weights


def losses(z, y, length, row_weights=None):
    t = torch.arange(z.shape[1])[None, :]
    distance = length[:, None] - 1 - t
    weight = (
        0.48 / length[:, None]
        + 0.28 * (distance == 0)
        + 0.14 * (distance == 1)
        + 0.10 * (distance == 2)
    )
    cost = 0.0
    if row_weights is not None:
        weight = weight * row_weights[:, None]
    for i, v in enumerate(z.split(WIDTHS, -1)):
        loss = F.cross_entropy(
            v.transpose(1, 2), y[:, :, i], ignore_index=-1, reduction="none"
        )
        cost = (
            cost
            + (loss * weight).sum(1).mean() * ([1.0, 0.85, 1.25, 1.15, 0.9, 1.55][i])
        )
    return cost


@torch.no_grad()
def validate(net, data):
    net.eval()
    seq = []
    all_outputs = []
    total = 0.0
    for idx, x, y, lens in data.iterate(64, False):
        z = net(x)
        total += float(losses(z, y, lens)) * len(idx)
        for j, k in enumerate(idx):
            output = z[j, : lens[j]].numpy()
            use = np.concatenate([output[: data.before[k]], output[-1:]])
            seq.append(estimates(use))
            all_outputs.append(use)
    m = summarize(data.rows, seq)
    return {
        **m,
        "loss": round(total / len(data.x), 5),
        "utility": utility(m),
    }, all_outputs


def fit(args, train, dev, kind):
    tic = time.process_time()
    torch.manual_seed(args.seed)
    net = Net(kind, *train.stats())
    count = sum(p.numel() for p in net.parameters())
    assert 50_000 <= count <= 300_000
    opt = torch.optim.AdamW(net.parameters(), lr=args.lr, weight_decay=0.018)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(
        opt, args.epochs, eta_min=0.00022
    )
    best = (-1e9, 0)
    history = []
    row_weights = duration_weights(train.length, train.rows) if args.balance else None
    folder = args.output / kind
    folder.mkdir(parents=True, exist_ok=True)
    print(kind, len(train.x), count, flush=True)
    for epoch in range(1, args.epochs + 1):
        net.train()
        loss_sum = 0.0
        for ids, x, y, lens in train.iterate(args.batch, True):
            z = net(x)
            loss = losses(
                z, y, lens, row_weights[ids] if row_weights is not None else None
            )
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 2.0)
            opt.step()
            loss_sum += float(loss.detach()) * len(ids)
        schedule.step()
        if epoch != 1 and epoch % 2 and epoch != args.epochs:
            continue
        stats, outputs = validate(net, dev)
        h = {
            "epoch": epoch,
            **stats,
            "trainLoss": round(loss_sum / len(train.x), 5),
            "cpuSec": round(time.process_time() - tic, 2),
        }
        history.append(h)
        print(kind, h, flush=True)
        rank = h["utility"], -h["loss"]
        if rank > best:
            best = rank
            sel = epoch
            np.savez(
                folder / "weights.npz",
                **{k: v.numpy() for k, v in net.state_dict().items()},
            )
            np.savez(
                folder / "dev.npz",
                **{r["id"]: x for r, x in zip(dev.rows, outputs, strict=True)},
            )
        card = {
            "type": kind,
            "seed": args.seed,
            "corpus": args.stage,
            "epochs": args.epochs,
            "batch": args.batch,
            "lr": args.lr,
            "torch": torch.__version__,
            "train": len(train.x),
            "negative": sum(r["target"] is None for r in train.rows),
            "waitCut": args.wait_cut,
            "absent": args.absent,
            "rejectParts": args.reject_parts,
            "balance": args.balance,
            "dev": len(dev.x),
            "selected": sel,
            "parameters": count,
            "sha256": sha((folder / "weights.npz").read_bytes()),
            "audio": sha(
                json.dumps({**train.audio, **dev.audio}, sort_keys=True).encode()
            ),
            "history": history,
        }
        (folder / "history.json").write_text(json.dumps(card, indent=2) + "\n")
    print(kind, "selected", sel, flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("old", type=Path)
    p.add_argument("folder", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument(
        "--kinds",
        nargs="+",
        choices=["pool", "gru", "causal", "slots"],
        default=["pool", "gru", "causal", "slots"],
    )
    p.add_argument("--epochs", type=int, default=24)
    p.add_argument("--stage", default="full")
    p.add_argument("--wait-cut", action="store_true")
    p.add_argument("--absent", action="store_true")
    p.add_argument("--reject-parts", action="store_true")
    p.add_argument("--balance", action="store_true")
    p.add_argument("--seed", type=int, default=17021)
    p.add_argument("--lr", type=float, default=0.0023)
    p.add_argument("--batch", type=int, default=48)
    args = p.parse_args()
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    tr, val = [
        Batches(
            rows, args.old, args.folder, args.wait_cut, args.absent, args.reject_parts
        )
        for rows in get_rows(args.stage)
    ]
    assert not set(tr.audio.values()) & set(val.audio.values())
    for kind in args.kinds:
        fit(args, tr, val, kind)
