"""Test whether brief evidence for an additional operation is lost by pooling.

This experiment was motivated by failures of the sentence-level guard. We use
the same speech and no additional synthesis or transcripts at inference.
"""

import argparse
import json
import re
import time
from pathlib import Path

import numpy as np
import torch
from adjacent import ROOT
from torch import nn
from torch.nn import functional as F

# isort: split
from common import sha
from features import load
from fit_pairs import pairs
from guard_train import INVALID, score, tags
from local import HIDDEN, LAGS, MEMORY, REDUCED, Local
from splits import rows


def band(row, other=None):
    """Approximate fractional position in an utterance, before adding margins.

    The paired examples differ by a single edited span. Infer that span from
    the common prefix and suffix. For old training negatives only the existing
    weak tag vocabulary can provide a time. Never use a test transcript.
    """

    def chars(text):
        return re.sub("[^가-힣]", "", text)

    s = chars(row["text"])
    if row["target"] or not s:
        return (0.0, 1.0)
    if other:
        a = chars(other["text"])
        start = 0
        while start < min(len(s), len(a)) and s[start] == a[start]:
            start += 1
        k = 0
        while k < min(len(s), len(a)) - start and a[-1 - k] == s[-1 - k]:
            k += 1
        end = len(s) - k
        if start < end:
            return start / len(s), end / len(s)
    events = [m.span() for pat in INVALID for m in re.finditer(pat, s)]
    if not events:
        return (0.0, 1.0)
    return min(a for a, _ in events) / len(s), max(b for _, b in events) / len(s)


class Samples:
    def __init__(self, a, records, classes, stats=None, localized=False):
        self.rows = records
        self.x = []
        self.before = []
        self.hashes = {}
        truth = []
        bounds = []
        lengths = []
        for i, row in enumerate(records):
            folder = a.old if row["id"].startswith(("more", "train")) else a.work
            with np.load(
                folder / "cache" / (row["id"] + ".npz"), allow_pickle=False
            ) as f:
                raw = f["x"]
                self.hashes[row["id"]] = str(f["sha256"])
                if "samples" in f:
                    samples = int(f["samples"])
                else:
                    pcm = load(folder / "wav" / (row["id"] + ".wav"))
                    assert sha(pcm) == self.hashes[row["id"]]
                    samples = len(pcm) // 2
                n = int(f["before"])
            end = ((samples + 5119) // 5120) * 8
            assert n < end <= len(raw) and n % 8 == 0
            self.x.append(torch.from_numpy(raw[:end].copy()))
            self.before.append(n)
            lengths.append(end)
            if localized:
                reference = (
                    records[i - 1] if "family" in row and not row["target"] else None
                )
                left, right = band(row, reference)
                # One frame represents 40 ms. The written fraction is only
                # a rough alignment so keep 0.48 s on either side.
                bounds.append(
                    [
                        max(0, int(left * samples / 640) - 12),
                        min(end, int(right * samples / 640) + 13),
                    ]
                )
            else:
                bounds.append([0, end])
            truth.append(
                [
                    *tags(row),
                    *[
                        float(not row["target"] and row.get("family") == c)
                        for c in classes
                    ],
                ]
            )
        if stats is None:
            n = sum(lengths)
            mean = sum(x.sum(0, dtype=torch.float64) for x in self.x) / n
            power = sum(x.square().sum(0, dtype=torch.float64) for x in self.x) / n
            inv = 1 / (0.07 + (power - mean.square()).clamp_min(0).sqrt())
            stats = mean.float(), inv.float()
        self.stats = stats
        for x in self.x:
            x.sub_(stats[0]).mul_(stats[1])
        self.length = torch.tensor(lengths)
        self.y = torch.tensor(truth)
        self.bounds = torch.tensor(bounds)

    def batches(self, training=False):
        length = self.length
        order = (length + (torch.rand(len(length)) * 40 if training else 0)).argsort()
        pieces = order.split(48)
        for k in torch.randperm(len(pieces)) if training else range(len(pieces)):
            ix = pieces[k]
            x = nn.utils.rnn.pad_sequence([self.x[i] for i in ix], batch_first=True)
            yield ix, x, self.length[ix], self.y[ix], self.bounds[ix]


class Spans(nn.Module):
    def __init__(self, n):
        super().__init__()
        self.reduce = nn.Linear(512, REDUCED)
        self.norm = nn.LayerNorm(REDUCED)
        self.mix = nn.Linear(REDUCED * len(LAGS), HIDDEN)
        self.score = nn.Linear(HIDDEN, 1)
        self.aux = nn.Linear(HIDDEN, n - 1)

    def forward(self, x):
        x = F.dropout(x, 0.18, self.training)
        h = F.relu(self.norm(self.reduce(x)))
        ctx = F.pad(h, (0, 0, MEMORY, 0))
        taps = torch.cat(
            [ctx[:, MEMORY - l : MEMORY - l + x.size(1)] for l in LAGS], dim=-1
        )
        latent = F.relu(self.mix(F.dropout(taps, 0.14, self.training)))
        return torch.cat([self.score(latent), self.aux(latent)], -1)


@torch.no_grad()
def evaluate(net, dataset):
    net.eval()
    scores = torch.zeros(len(dataset.rows))
    series = {}
    for ix, x, n, _, _ in dataset.batches():
        logits = net(x)[:, :, 0].cummax(1).values
        for j, i in enumerate(ix):
            r = dataset.rows[i]
            scores[i] = logits[j, n[j] - 1]
            series[r["id"]] = torch.cat(
                [logits[j, 7 : dataset.before[i] : 8], scores[i][None]]
            ).numpy()
    return score(scores, dataset.y[:, 0]), series


def fit(a):
    if a.output.exists():
        raise FileExistsError(a.output)
    torch.manual_seed(a.seed)
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    base, regular = rows()
    ptrain, pdev = pairs()
    classes = sorted({r["family"] for r in ptrain})
    # Ignore unlabelled patterns in old unrelated requests. The previous
    # support classifier is still responsible for rejecting missing fields.
    subset = [r for r in base if r["target"] or any(tags(r)[1:17])]
    train = Samples(a, subset + ptrain, classes, localized=a.localize)
    dev = Samples(a, regular, classes, train.stats)
    contrast = Samples(a, pdev, classes, train.stats)
    hashes = {**train.hashes, **dev.hashes, **contrast.hashes}
    assert (
        len(hashes)
        == len(set(hashes.values()))
        == len(train.rows) + len(regular) + len(pdev)
    )
    net = Spans(train.y.shape[1])
    params = sum(x.numel() for x in net.parameters())
    assert params + 267312 <= 300000
    a.output.mkdir(exist_ok=False, parents=True)
    opt = torch.optim.AdamW(net.parameters(), lr=0.0025, weight_decay=0.02)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(
        opt, a.epochs, eta_min=0.00035
    )
    freq = train.y.mean(0).clamp_min(0.001)
    weight = ((1 - freq) / freq).sqrt().clamp(1, 8)
    weight[0] = 2.0
    best = None
    history = []
    start = time.process_time()
    for epoch in range(1, a.epochs + 1):
        net.train()
        for _, x, n, y, bounds in train.batches(True):
            frames = net(x)
            positions = torch.arange(x.shape[1])[None]
            full = positions >= n[:, None]
            local = full | (positions < bounds[:, :1]) | (positions >= bounds[:, 1:])
            # When the main detector must fire, restrict its training
            # gradient to the edited or weakly aligned span. Never narrow
            # the set of frames that can cause a false alarm on positives.
            main = frames[:, :, 0].masked_fill(local, -torch.inf).amax(1)
            aux = frames[:, :, 1:].masked_fill(full[:, :, None], -torch.inf).amax(1)
            z = torch.cat([main[:, None], aux], -1)
            loss = F.binary_cross_entropy_with_logits(
                z, y, pos_weight=weight, reduction="none"
            )
            cost = loss[:, 0].mean() + 2.5 * loss[:, 1:].mean()
            opt.zero_grad(set_to_none=True)
            cost.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 2.0)
            opt.step()
        scheduler.step()
        if epoch % 2 == 0 or epoch == a.epochs:
            m, reg = evaluate(net, dev)
            c, con = evaluate(net, contrast)
            value = {
                "epoch": epoch,
                "dev": m,
                "contrast": c,
                "cpuSec": round(time.process_time() - start, 2),
            }
            print(value, flush=True)
            history.append(value)
            rank = (m["AUROC"] + c["AUROC"], -m["falseAt90"] - c["falseAt90"])
            if best is None or rank > best:
                best = rank
                selected = epoch
                weights = {
                    k: v.numpy()
                    for k, v in net.state_dict().items()
                    if not k.startswith("aux.")
                }
                count = sum(x.size for x in weights.values())
                np.savez(
                    a.output / "guard.npz",
                    **weights,
                    center=train.stats[0].numpy(),
                    scale=train.stats[1].numpy(),
                )
                np.savez(a.output / "dev.npz", **reg)
                np.savez(a.output / "contrast.npz", **con)
    card = {
        "type": "local",
        "seed": a.seed,
        "localized": a.localize,
        "epochs": a.epochs,
        "selected": selected,
        "parameters": count,
        "trainingParameters": params,
        "trainingRequests": len(train.rows),
        "history": history,
        "audio": sha(json.dumps(hashes, sort_keys=True).encode()),
        "sha256": sha((a.output / "guard.npz").read_bytes()),
    }
    Local(a.output / "guard.npz", card["sha256"])
    (a.output / "history.json").write_text(json.dumps(card, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=ROOT.name)
    for key in ("old", "work", "output"):
        parser.add_argument(key, type=Path)
    parser.add_argument("--epochs", type=int, default=16)
    parser.add_argument("--seed", type=int, default=20171)
    parser.add_argument("--localize", action="store_true")
    fit(parser.parse_args())
