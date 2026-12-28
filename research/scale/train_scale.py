"""Flow CUDA trainer. CPU is an explicit test mode. Each run owns a new directory."""

import argparse
import gzip
import hashlib
import json
import math
import os
import random
import sys
import time
from itertools import islice
from pathlib import Path

os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "flow"))

import fit
import torch
from torch import nn
from torch.nn import functional as F

fit.install("teacher")
base = fit.base
# Keep the front end, slot count, depth, objectives and dropout fixed.
# Vary width, FFN (2x width) and number of attention heads.
PROFILES = {
    "228k": (32, 2, 228428),
    "2m": (264, 4, 1989772),
    "10m": (624, 8, 10050892),
}
WEIGHTS = (1, 0.35, 0.32, 0.12, 0.12, 0.32, 0.32, 0.13)
HEADS = ("op", "scope", "unit", "start", "end", "arg1", "arg2", "arg3")


class Flow(nn.Module):
    """Width-scaled version of wiring/train.py. Test exact parity at width 32."""

    def __init__(self, size):
        super().__init__()
        d, heads, expected = PROFILES[size]
        self.embed = nn.Embedding(8192, 24, padding_idx=0)
        self.project = nn.Linear(24, d, bias=False)
        self.pos = nn.Embedding(48, d)
        self.block = nn.TransformerEncoderLayer(d, heads, d * 2, 0.05, batch_first=True)
        self.query = nn.Embedding(16, d)
        self.decoder = nn.TransformerDecoderLayer(
            d, heads, d * 2, 0.05, batch_first=True
        )
        self.op = nn.Linear(d, len(base.OPS))
        self.scope = nn.Linear(d, len(base.SCOPES))
        self.unit = nn.Linear(d, len(base.UNITS))
        self.start = nn.Linear(d, d, bias=False)
        self.end = nn.Linear(d, d, bias=False)
        self.args = nn.ModuleList(nn.Linear(d, d, bias=False) for _ in range(3))
        nn.init.normal_(self.embed.weight, std=0.22)
        nn.init.zeros_(self.embed.weight[0])
        nn.init.normal_(self.pos.weight, std=0.025)
        self.parameters_count = sum(p.numel() for p in self.parameters())
        if self.parameters_count != expected:
            raise ValueError(
                f"Unexpected parameter count {self.parameters_count} for {size}"
            )

    def forward(self, ids, table):
        pad = ids == 0
        seq = table[ids]
        if self.training:
            seq = seq.masked_fill(torch.rand_like(seq, dtype=torch.float) < 0.07, 0)
        pooled = (
            self.embed(seq).sum(2) / (seq != 0).sum(2, keepdim=True).clamp(min=1).sqrt()
        )
        x = self.block(
            self.project(pooled) + self.pos.weight[: ids.size(1)],
            src_key_padding_mask=pad,
        )
        z = self.decoder(
            self.query.weight.expand(ids.size(0), -1, -1),
            x,
            memory_key_padding_mask=pad,
        )

        def point(layer, target):
            return layer(z) @ target.transpose(1, 2) / math.sqrt(z.size(-1))

        return [
            self.op(z),
            self.scope(z),
            self.unit(z),
            point(self.start, x).masked_fill(pad[:, None], -1e4),
            point(self.end, x).masked_fill(pad[:, None], -1e4),
            *(point(layer, z) for layer in self.args),
        ]


def read(path):
    opener = open if path.suffix == ".jsonl" else gzip.open
    with opener(path, "rt", encoding="utf-8") as f:
        for line in f:
            obj = json.loads(line)
            yield obj["text"], obj["graph"]


def fingerprint(text):
    words = ("#" if w[0].isdigit() else w for w in base.tokens(text))
    return hashlib.sha256(" ".join(words).encode()).digest()


def batch(rows, device):
    # Build a per-batch lookup table. The stable feature IDs come from Wiring.
    vocab = {(): 0}
    ids, labels = [], []
    for text, graph in rows:
        words = base.tokens(text)
        if not 1 <= len(words) <= 48 or len(graph) != 16:
            raise ValueError("Invalid Flow example shape")
        ids.append([vocab.setdefault(x, len(vocab)) for x in base.encode(words)])
        labels.append(base.targets(graph))

    def padded(items):
        width = max(map(len, items))
        return torch.tensor(
            [list(x) + [0] * (width - len(x)) for x in items],
            dtype=torch.long,
            device=device,
        )

    return padded(ids), padded(vocab), torch.tensor(labels, device=device)


def batches(source, batch_size, *, train=False, rng=None, excluded=None):
    # Only retain a window of examples, even for the 300k set.
    while window := list(islice(source, batch_size * 16)):
        if train:
            for text, g in window:
                if not fit.allowed(g):
                    raise ValueError("Forbidden operation pair in training")
                if excluded and fingerprint(text) in excluded:
                    raise ValueError("Train/validation overlap")
        if rng:
            rng.shuffle(window)
            window.sort(key=lambda r: len(base.tokens(r[0])))
        packs = [window[i : i + batch_size] for i in range(0, len(window), batch_size)]
        if rng:
            rng.shuffle(packs)
        yield from packs


def training_batches(args, excluded):
    if args.smoke:
        yield list(base.stream(32, 772))
        return

    def prefix():
        # Raise during window construction, before a truncated final batch is trained.
        stream = read(args.train)
        for i in range(args.rows):
            pair = next(stream, None)
            if pair is None:
                raise ValueError(f"Requested {args.rows} rows but found only {i}")
            yield pair

    rng = random.Random(args.seed)
    while True:
        yield from batches(
            prefix(), args.batch_size, train=True, rng=rng, excluded=excluded
        )


def objective(scores, y, cls):
    loss = 0
    for i, (out, weight) in enumerate(zip(scores, WEIGHTS, strict=True)):
        gold = y[:, :, i].reshape(-1)
        raw = F.cross_entropy(
            out.flatten(0, 1), gold, weight=cls if i == 0 else None, reduction="sum"
        )
        loss += weight * raw / (gold != -100).sum().clamp(min=8)
    return loss


@torch.no_grad()
def evaluate(net, args, cls):
    net.eval()
    exact = rows = total = 0
    correct = torch.zeros(len(HEADS), dtype=torch.long, device=args.device)
    for pack in batches(read(args.valid), args.batch_size):
        ids, table, y = batch(pack, args.device)
        scores = net(ids, table)
        total += objective(scores, y, cls) * len(pack)
        pred = torch.stack([x.argmax(-1) for x in scores], dim=-1)
        ok = ((pred == y) | (y == -100)).all(1)
        correct += ok.sum(0)
        exact += ok.all(1).sum()
        rows += len(pack)
    return {
        "rows": rows,
        "loss": float(total) / rows,
        "exact": int(exact),
        "exact_rate": int(exact) / rows,
        "per_head_exact": dict(zip(HEADS, correct.tolist())),
    }


def sha256(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def train(args, *, init=None, peak_lr=0.004):
    if args.device == "cuda" and not torch.cuda.is_available():
        raise RuntimeError("CUDA unavailable. No CPU fallback.")
    start = time.monotonic()
    torch.set_num_threads(1)
    torch.manual_seed(args.seed)
    torch.use_deterministic_algorithms(True)
    gpu = None
    if args.device == "cuda":
        gpu = torch.cuda.get_device_name(0)
        torch.cuda.reset_peak_memory_stats()
    report = {
        "mode": "smoke" if args.smoke else "train",
        "device": args.device,
        "gpu": gpu,
        "size": args.size,
        "width": PROFILES[args.size][0],
        "heads": PROFILES[args.size][1],
        "parameters": PROFILES[args.size][2],
        "seed": args.seed,
        "torch": str(torch.__version__),
        "cuda": torch.version.cuda,
        "steps": args.steps,
        "batch_size": args.batch_size,
        "rows": args.rows,
        "files": {},
        "validation": None,
    }
    excluded = set()
    if not args.smoke:
        excluded = {fingerprint(text) for text, _ in read(args.valid)}
        if not excluded:
            raise ValueError("Empty validation set")
        report["files"] = {"train": sha256(args.train), "valid": sha256(args.valid)}
    args.out.mkdir(parents=True, exist_ok=False)
    net = Flow(args.size).to(args.device)
    if init is not None:
        parent, parent_hash = init
        net.load_state_dict(parent.state_dict(), strict=True)
        report["parent_checkpoint_sha256"] = parent_hash
        report["peak_lr"] = peak_lr
    opt = torch.optim.AdamW(net.parameters(), lr=0.003)
    schedule = (
        None
        if args.steps == 1
        else torch.optim.lr_scheduler.OneCycleLR(
            opt, peak_lr, args.steps, pct_start=0.09, final_div_factor=5
        )
    )
    cls = torch.ones(len(base.OPS), device=args.device)
    cls[0] = 0.28
    initial = net.op.weight.detach().clone()
    stream = training_batches(args, excluded)
    rows_seen = 0
    loss_sum = torch.zeros((), device=args.device)
    train_start = time.monotonic()
    for step in range(1, args.steps + 1):
        pack = next(stream)
        ids, table, y = batch(pack, args.device)
        opt.zero_grad(set_to_none=True)
        loss = objective(net(ids, table), y, cls)
        loss.backward()
        norm = nn.utils.clip_grad_norm_(net.parameters(), 1.0, error_if_nonfinite=True)
        opt.step()
        if schedule:
            schedule.step()
        loss_sum += loss.detach() * len(pack)
        rows_seen += len(pack)
        if step == 1:
            delta = (net.op.weight.detach() - initial).abs().max().item()
            if not (
                math.isfinite(loss.item()) and norm.item() > 0 and 0 < delta < math.inf
            ):
                raise RuntimeError("No valid update to operation predictor")
            report["first_update"] = {
                "loss": loss.item(),
                "gradient_norm": norm.item(),
                "max_abs_delta": delta,
            }
        if step == 1 or step % 250 == 0 or step == args.steps:
            print(
                json.dumps(
                    {
                        "step": step,
                        "rows_seen": rows_seen,
                        "loss": loss.item(),
                        "seconds": round(time.monotonic() - train_start, 3),
                    },
                    allow_nan=False,
                ),
                flush=True,
            )
    if args.device == "cuda":
        torch.cuda.synchronize()
    report.update(
        train_seconds=time.monotonic() - train_start,
        rows_seen=rows_seen,
        mean_loss=loss_sum.item() / rows_seen,
    )
    if not args.smoke:
        report["validation"] = evaluate(net, args, cls)
        state = {k: v.cpu() for k, v in net.state_dict().items()}
        if not all(torch.isfinite(v).all() for v in state.values()):
            raise RuntimeError("Nonfinite checkpoint")
        path = args.out / "model.pt"
        checkpoint = {
            "state_dict": state,
            "size": args.size,
            "ops": base.OPS,
            "scopes": base.SCOPES,
            "units": base.UNITS,
            "seed": args.seed,
            "steps": args.steps,
            "files": report["files"],
        }
        torch.save(checkpoint, path.with_suffix(".tmp"))
        path.with_suffix(".tmp").replace(path)
        report["checkpoint_sha256"] = sha256(path)
    report["peak_cuda_bytes"] = torch.cuda.max_memory_allocated() if gpu else 0
    report["elapsed_seconds"] = time.monotonic() - start
    # The report is the success marker. Interrupted runs cannot replace prior results.
    path = args.out / "report.json"
    path.with_suffix(".tmp").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n"
    )
    path.with_suffix(".tmp").replace(path)
    print(json.dumps(report), flush=True)
    return report


def parse(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--device", choices=("cuda", "cpu"), default="cuda")
    p.add_argument("--size", choices=PROFILES, default="228k")
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--smoke", action="store_true")
    p.add_argument("--train", type=Path)
    p.add_argument("--valid", type=Path)
    p.add_argument("--rows", type=int)
    p.add_argument("--steps", type=int)
    p.add_argument("--batch-size", type=int)
    p.add_argument("--seed", type=int, default=403)
    args = p.parse_args(argv)
    if args.smoke:
        if any(
            x is not None
            for x in (args.train, args.valid, args.rows, args.steps, args.batch_size)
        ):
            p.error("--smoke uses exactly one generated 32-row batch")
        args.rows, args.batch_size, args.steps = 32, 32, 1
    else:
        if (
            not args.train
            or not args.valid
            or args.train.resolve() == args.valid.resolve()
        ):
            p.error("Specify separate --train and --valid gzip JSONL files")
        if args.batch_size is None:
            args.batch_size = 64
        if any(x is None or x <= 0 for x in (args.steps, args.rows, args.batch_size)):
            p.error("Specify positive --steps, --rows and --batch-size")
    return args


if __name__ == "__main__":
    train(parse())
