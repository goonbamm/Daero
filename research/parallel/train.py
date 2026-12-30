"""One CPU. No downloads or model initialization from a checkpoint."""
import argparse
import base64
import collections
import hashlib
import json
import pathlib
import time

import torch
from torch import nn
from torch.nn.functional import binary_cross_entropy_with_logits, cross_entropy

torch.set_num_threads(1)
torch.set_num_interop_threads(1)
torch.use_deterministic_algorithms(True)
SEED = 7031
WIDTH = 64
EPOCHS = 22
KEYS = ("action", "fields", "output", "write", "nodes", "view")


class Parallel(nn.Module):
    def __init__(self, vocab, n):
        super().__init__()
        self.embed = nn.EmbeddingBag(vocab, WIDTH, mode="sum")
        nn.init.normal_(self.embed.weight, std=0.05)
        self.out = nn.Linear(WIDTH, n)

    def forward(self, ids, positions):
        h = self.embed(ids, positions)
        return self.out(torch.tanh(h))


def arrays(rows, labels, ops):
    ids, offsets, targets, flags = [], [], [], []
    for row in rows:
        offsets.append(len(ids))
        ids.extend(row["x"])
        y = row["y"]
        targets.append([v.index(y[k]) if y.get(k) in v else -100 for k, v in labels.items()])
        flags.append([float(k in row["ops"]) for k in ops])
    return map(torch.tensor, (ids, offsets, targets, flags))


def fit(train, test, epochs, export=None):
    torch.manual_seed(SEED)
    tags = collections.defaultdict(set)
    for r in train:
        for k, v in r["y"].items():
            tags[k].add(v)
    labels = {k: sorted(tags[k]) for k in sorted(tags)}
    ops = sorted({k for r in train for k in r["ops"]})
    width = max(map(len, labels.values()))
    indices, index, weights = [], 0, []
    for k, v in labels.items():
        indices.append(list(range(index, index + len(v))) + [-1] * (width - len(v)))
        weights.append(3.0 if k in KEYS else 1.0)
        index += len(v)
    indices = torch.tensor(indices)
    weights = torch.tensor(weights)
    model = Parallel(train[0]["vocabSize"], index + len(ops))
    opt = torch.optim.AdamW(model.parameters(), lr=0.014, weight_decay=0.01)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, epochs, eta_min=0.002)
    n = len(train)
    for epoch in range(epochs):
        order = torch.randperm(n).tolist()
        for i in range(0, n, 64):
            batch = [train[j] for j in order[i:i + 64]]
            ids, offsets, targets, flags = arrays(batch, labels, ops)
            logits = model(ids, offsets)
            cats = logits[:, indices].masked_fill(indices[None] < 0, -1e6)
            losses = cross_entropy(cats.transpose(1, 2), targets, reduction="none")
            w = weights * (targets != -100)
            loss = ((losses * w).sum(1) / w.sum(1)).mean()
            build = torch.tensor([r["y"]["action"] == "build" for r in batch])
            if build.any():
                bce = binary_cross_entropy_with_logits(logits[build, index:], flags[build],
                                                        pos_weight=torch.tensor(3.0))
                loss = loss + 1.4 * bce
            opt.zero_grad()
            loss.backward()
            opt.step()
        schedule.step()
    model.eval()
    with torch.inference_mode():
        ids, offsets, _, _ = arrays(test, labels, ops)
        raw = model(ids, offsets)
        best = raw[:, indices].masked_fill(indices[None] < 0, -1e6).argmax(2).tolist()
        if export is not None:
            payload = {"labels": labels, "ops": ops, "width": WIDTH, "vocab": train[0]["vocabSize"],
                       "parameters": sum(p.numel() for p in model.parameters()),
                       "seed": SEED, "epochs": epochs}
            for name, p in model.named_parameters():
                data = p.detach().numpy().astype("<f4").tobytes()
                payload[name] = base64.b64encode(data).decode("ascii")
            export.write_text(json.dumps(payload, separators=(",", ":")) + "\n")
            (export.parent / "parity.json").write_text(json.dumps(
                [{"id": r["id"], "raw": v} for r, v in zip(test[:5], raw[:5].tolist())]))
            print("parameters", payload["parameters"], "heads", len(labels), "+", len(ops))
    return [dict(zip(labels, (v[i] for v, i in zip(labels.values(), pred)))) for pred in best]


def metrics(examples):
    counts = collections.Counter()
    for y, pred in examples:
        counts["all"] += 1
        counts["action"] += y["action"] == pred["action"]
        if y["action"] != "build":
            continue
        counts["build"] += 1
        for k in ("write", "output", "nodes"):
            counts[k] += y[k] == pred.get(k)
        matches = lambda prefix: all(pred.get(k) == v for k, v in y.items() if k.startswith(prefix))
        counts["fieldSignature"] += matches("field")
        counts["exactGraphWithAction"] += matches("")
    return dict(counts)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("rows", type=pathlib.Path)
    parser.add_argument("out", type=pathlib.Path)
    parser.add_argument("--pilot", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=False)
    all_rows = [json.loads(line) for line in args.rows.read_text().splitlines()]
    assert len({r["id"] for r in all_rows}) == len(all_rows)
    curated = [r for r in all_rows if r["set"] != "legacy"]
    legacy = [r for r in all_rows if r["set"] == "legacy"]
    stats = {"sha256": hashlib.sha256(args.rows.read_bytes()).hexdigest(),
             "torch": torch.__version__, "seed": SEED, "epochs": 2 if args.pilot else EPOCHS,
             "counts": dict(collections.Counter(r["set"] for r in all_rows))}
    start = time.monotonic()
    if not args.pilot:
        for name, add in [("base", False), ("extended", True)]:
            records = []
            for fold in range(5):
                train = [r for r in curated if r["fold"] != fold and (add or r["set"] == "base")]
                test = [r for r in curated if r["fold"] == fold]
                assert not {r["root"] for r in train}.intersection(r["root"] for r in test)
                predictions = fit(train, test, EPOCHS)
                records.extend(zip(test, predictions))
            stats[name] = {kind: metrics((r["y"], p) for r, p in records if r["set"] == kind)
                           for kind in ("base", "short")}
            print(name, stats[name], round(time.monotonic() - start, 2), flush=True)
    # Rebalance scarce curated prompts relative to templated language.
    fit(curated * 3 + legacy, curated[:5], stats["epochs"], args.out / "model.json")
    stats["elapsedSeconds"] = round(time.monotonic() - start, 3)
    (args.out / "training.json").write_text(json.dumps(stats, indent=2) + "\n")
    print(stats)


if __name__ == "__main__":
    main()
