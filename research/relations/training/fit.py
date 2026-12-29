"""One CPU, no downloads. Fit the relation head and a matched dot-product control."""

import argparse
import base64
import gzip
import hashlib
import json
import math
import time
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F

D, K, R = 32, 8, 8
SEEDS = [403, 404, 405]
BATCH = 64
SCALES = [0, 0.125, 0.25, 0.5, 0.75, 1, 1.5, 2]


def packed_bag(rows, col):
    # Weights are normalized over the actually present terms. The integer
    # features are exactly those looked up by the browser.
    width = max(1, max(len(r[col]) for r in rows))
    x = torch.tensor([r[col] + [0] * (width - len(r[col])) for r in rows])
    w = (x % 4).float()
    return x // 4, w / w.norm(dim=1, keepdim=True).clamp(min=1.0)


def batch(rows, data):
    spans = [packed_bag(rows, col) for col in (4, 5)]
    roles = torch.tensor([r[0] for r in rows])
    answer = torch.tensor([r[1] for r in rows])
    negative = torch.tensor([r[2] for r in rows])
    n = max(data["widths"])
    prior = torch.tensor([r[3] + [0.0] * (n - len(r[3])) for r in rows])
    base = torch.tensor(data["offsets"])[roles]
    width = torch.tensor(data["widths"])[roles]
    relative = torch.arange(n)[None, :]
    mask = relative < width[:, None]
    ids = (base[:, None] + relative).masked_fill(~mask, 0)
    return spans, roles, ids, mask, answer, negative, prior


class Selector(nn.Module):
    def __init__(self, data, kind):
        super().__init__()
        self.kind = kind
        self.lexicon = nn.Parameter(torch.randn(len(data["vocab"]), D) * 0.08)
        self.destination = nn.Parameter(torch.randn(len(data["targets"]), D) * 0.16)
        if kind == "cp":
            self.left = nn.Parameter(torch.randn(D, K) / math.sqrt(D))
            self.right = nn.Parameter(torch.randn(D, K) / math.sqrt(D))
            self.relation = nn.Parameter(torch.randn(R, K) * 0.5)
            self.bias = nn.Parameter(torch.zeros(R))

    def forward(self, inputs):
        spans, roles, ids, mask = inputs[:4]
        global_x, local_x = [
            F.embedding_bag(ix, self.lexicon, mode="sum", per_sample_weights=wt)
            for ix, wt in spans
        ]
        # Match feature dropout and lookup tables in both arms.
        x = F.dropout(global_x + 0.5 * local_x, p=0.12, training=self.training)
        y = self.destination[ids]
        if self.kind == "cp":
            p = (x @ self.left) * self.relation[roles]
            context = 1.0 + torch.tanh(local_x)
            q = (y * context[:, None, :]) @ self.right
            raw = (p[:, None, :] * q).sum(dim=2)
            # One relative intercept per role. Adding a constant to every
            # target would cancel inside softmax.
            raw[:, 0] += self.bias[roles]
        else:
            raw = (x[:, None, :] * y).sum(dim=2)
        return raw.masked_fill(~mask, -1e5)


def objective(logits, inputs):
    ans, alt = inputs[4:6]
    i = torch.arange(ans.size(0))
    paired = F.softplus(0.8 + logits[i, alt] - logits[i, ans]).mean()
    return F.cross_entropy(logits, ans) + 0.3 * paired


@torch.no_grad()
def quantize(model):
    result = {}
    for key, arr in model.named_parameters():
        scale = float(arr.abs().max().clamp(min=1e-8)) / 127
        q = (arr / scale).round().clamp(-127, 127).to(torch.int8)
        result[key] = {
            "dims": list(arr.shape),
            "scale": scale,
            "bytes": base64.b64encode(q.numpy().tobytes()).decode("ascii"),
        }
        arr.copy_(q * scale)
    return result


@torch.no_grad()
def diagnose(model, data, valid):
    logits, target, prior = model(valid), valid[4], valid[6]
    width = torch.tensor(data["widths"])[valid[1]]
    candidates = []
    for scale in SCALES:
        adjusted = (prior + logits * scale).masked_fill(~valid[3], -1e5)
        loss = F.cross_entropy(adjusted, target)
        correct = int((adjusted.argmax(1) == target).sum())
        candidates.append({"weight": scale, "correct": correct, "nll": float(loss)})
    weight = min(candidates, key=lambda c: (c["nll"], c["weight"]))["weight"]
    score = (logits.argmax(1) == target).float()
    metrics = {
        "roleCorrect": int(score.sum()),
        "total": target.numel(),
        "uniformExpected": float((1.0 / width).sum()),
        "correctByRole": {
            name: int(score[valid[1] == i].sum())
            for i, name in enumerate(data["relations"])
        },
        "mixing": candidates,
        "weight": weight,
    }
    return logits, metrics


def fit(data, kind, seed, features_sha, epochs, root, deadline):
    begin = time.process_time()
    if begin >= deadline:
        raise RuntimeError("CPU limit before training")
    torch.manual_seed(seed)
    model = Selector(data, kind)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.016, weight_decay=0.03)
    train = data["train"]
    val = batch(data["validation"], data)
    n = len(train)
    assert n % BATCH == 0
    train_all = batch(train, data)
    # Same per-epoch permutations and dropout streams across arms.
    rng = torch.Generator().manual_seed(58201 + seed)
    torch.manual_seed(34000 + seed)
    losses = []
    for epoch in range(epochs):
        indices = torch.randperm(n, generator=rng)
        loss_sum = 0.0
        for ids in indices.split(BATCH):
            if time.process_time() >= deadline:
                raise RuntimeError("CPU limit during training")
            spans = [(i[ids], w[ids]) for i, w in train_all[0]]
            inputs = [spans] + [part[ids] for part in train_all[1:]]
            frac = epoch / epochs
            optimizer.param_groups[0]["lr"] = (
                0.002 + 0.014 * (1 + math.cos(math.pi * frac)) / 2
            )
            optimizer.zero_grad(set_to_none=True)
            logits = model(inputs)
            loss = objective(logits, inputs)
            loss_sum += float(loss.detach())
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            optimizer.step()
        losses.append(loss_sum * BATCH / n)
    model.eval()
    before, _ = diagnose(model, data, val)
    weights = quantize(model)
    quant, metrics = diagnose(model, data, val)
    artifact = {
        "version": 1,
        "kind": kind,
        "seed": seed,
        "examples": n,
        "features": features_sha,
        "vocab": data["vocab"],
        "weight": metrics["weight"],
        "tensors": weights,
    }
    if "mask" in data:
        artifact["mask"] = data["mask"]
    stamp = root / f"{kind}-{n}-{seed}"
    raw = (
        json.dumps(artifact, ensure_ascii=False, separators=(",", ":")) + "\n"
    ).encode()
    with stamp.with_suffix(".json").open("xb") as stream:
        stream.write(raw)
    values = [row[:w] for row, w in zip(quant.tolist(), val[3].sum(1).tolist())]
    with stamp.with_suffix(".test.json").open("x") as stream:
        json.dump(values, stream)
    ok = losses[-1] < losses[0] and metrics["roleCorrect"] > metrics["uniformExpected"]
    report = {
        "kind": kind,
        "seed": seed,
        "n": n,
        "passesPilot": ok,
        "parameters": sum(p.numel() for p in model.parameters()),
        "tensorBytes": sum(len(base64.b64decode(t["bytes"])) for t in weights.values()),
        "modelSha256": hashlib.sha256(raw).hexdigest(),
        "jsonBytes": len(raw),
        "losses": losses,
        "updates": epochs * n // BATCH,
        "validation": metrics,
        "quantizedChoiceChanges": int((before.argmax(1) != quant.argmax(1)).sum()),
        "cpuSeconds": time.process_time() - begin,
    }
    print(
        kind,
        seed,
        n,
        round(losses[0], 3),
        round(losses[-1], 3),
        metrics["roleCorrect"],
        "weight",
        metrics["weight"],
        "CPU s",
        round(report["cpuSeconds"], 3),
        flush=True,
    )
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("size", type=int, choices=(1024, 8192))
    parser.add_argument("--budget", type=float, default=600)
    args = parser.parse_args()
    assert 0 < args.budget <= 1200
    start = time.process_time()
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    torch.use_deterministic_algorithms(True)
    args.destination.mkdir(parents=True, exist_ok=True)
    n = args.size
    if n == 8192:
        pilot = json.loads((args.destination / "fit-1024.json").read_text())
        assert len(pilot["runs"]) == 6 and all(x["passesPilot"] for x in pilot["runs"])
        assert args.budget + pilot["cpuSeconds"] < 1800
    raw = gzip.decompress((args.source / f"features-{n}.json.gz").read_bytes())
    data = json.loads(raw)
    assert len(data["train"]) == n and len(data["validation"]) == 256
    sha = hashlib.sha256(raw).hexdigest()
    epochs = 20 if n == 1024 else 10
    runs = []
    for seed in SEEDS:
        for kind in ("cp", "linear"):
            runs.append(
                fit(
                    data, kind, seed, sha, epochs, args.destination, start + args.budget
                )
            )
    result = {
        "features": sha,
        "torch": str(torch.__version__),
        "threads": torch.get_num_threads(),
        "batch": BATCH,
        "epochs": epochs,
        "runs": runs,
        "cpuSeconds": time.process_time() - start,
    }
    with (args.destination / f"fit-{n}.json").open("x") as stream:
        json.dump(result, stream, indent=2)
        stream.write("\n")


if __name__ == "__main__":
    main()
