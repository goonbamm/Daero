"""A character n-gram reader trained on the same labels, both clean and greedy text."""

import argparse
import json
import time
from collections import Counter
from pathlib import Path

import numpy as np
import torch
from common import read, sha
from fit import get_rows
from lexical import Reader, grams
from policy import estimates, summarize, utility
from targets import WIDTHS, encode, supervision
from torch.nn import functional as F


def train_text(args, *, dataset=None):
    torch.set_num_threads(1)
    torch.manual_seed(443)
    training, dev = get_rows("full") if dataset is None else dataset
    audio = {r["id"]: r for r in read(args.input)}
    cnt = Counter()
    cases = []
    for row in training:
        transcript = audio[row["id"]]["text"]
        for text in [row["text"], transcript[-1]]:
            cnt.update(grams(text))
            cases.append((text, encode(row["target"])))
        # Sample prefixes in addition to the end. Oversample final decisions.
        steps = len(transcript)
        labels = supervision(row, steps * 8, steps * 5120, True)
        for i in sorted({steps // 3, steps * 2 // 3, steps - 2}):
            if i >= 0 and transcript[i]:
                cases.append((transcript[i], labels[i].tolist()))
    # Deterministic frequency pruning on training strings only, including a
    # lexical tie break at the budget boundary. Leave room for the bias.
    eligible = [w for w, n in cnt.items() if n >= 4]
    chosen = sorted(eligible, key=lambda k: (-cnt[k], k))[:14000]
    vocab = {w: i for i, w in enumerate(chosen)}
    d = sum(WIDTHS)
    assert (len(vocab) + 1) * d <= 300000
    bias = torch.nn.Parameter(torch.zeros(d))
    weight = torch.nn.EmbeddingBag(len(vocab), d, mode="sum")
    torch.nn.init.zeros_(weight.weight)
    opt = torch.optim.AdamW([weight.weight, bias], lr=0.021, weight_decay=0.15)

    def ids(s):
        return torch.tensor(
            sorted(vocab[w] for w in grams(s) if w in vocab), dtype=torch.long
        )

    xs = [ids(s) for s, _ in cases]
    ys = torch.tensor([l for _, l in cases])

    def collect(parts, drop):
        start = torch.tensor([0] + list(map(len, parts[:-1]))).cumsum(0)
        ids = torch.cat(parts)
        mask = F.dropout(torch.ones(len(ids)), 0.20, drop)
        return weight(ids, start, per_sample_weights=mask) + bias

    history = []
    best = (-np.inf, 0)
    args.out.mkdir(exist_ok=True, parents=True)
    t = time.process_time()
    for epoch in range(1, 19):
        for batch in torch.randperm(len(cases)).split(128):
            z = collect([xs[i] for i in batch], True)
            y = ys[batch]
            loss = sum(
                F.cross_entropy(a, y[:, j], ignore_index=-1, reduction="sum") / len(y)
                for j, a in enumerate(z.split(WIDTHS, -1))
            )
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
        if epoch % 3:
            continue
        with torch.no_grad():
            sequences = []
            scores = {}
            for row in dev:
                text = audio[row["id"]]["text"]
                logits = collect([ids(x) for x in text], False).numpy()
                scores[row["id"]] = logits
                sequences.append(estimates(logits))
        result = summarize(dev, sequences)
        stat = {
            "epoch": epoch,
            **result,
            "utility": utility(result),
            "cpuSec": round(time.process_time() - t, 2),
        }
        print(stat, flush=True)
        history.append(stat)
        if (stat["utility"], stat["final"]) > best:
            best = stat["utility"], stat["final"]
            selected = epoch
            np.savez(
                args.out / "lexical.npz",
                weight=weight.weight.detach().numpy(),
                bias=bias.detach().numpy(),
                vocab=np.array(chosen),
            )
            np.savez(args.out / "dev.npz", **scores)
    textmodel = Reader(args.out)
    with np.load(args.out / "dev.npz") as ref:
        for row in dev:
            key = row["id"]
            x = np.array([textmodel.logits(t) for t in audio[key]["text"]])
            np.testing.assert_allclose(x, ref[key], rtol=1e-4, atol=2e-5)
    details = {
        "train": len(training),
        "selected": selected,
        "parameters": len(vocab) * d + d,
        "vocab": len(vocab),
        "eligible": len(eligible),
        "trainingSamples": len(cases),
        "seed": 443,
        "history": history,
        "sha256": sha((args.out / "lexical.npz").read_bytes()),
    }
    (args.out / "history.json").write_text(json.dumps(details, indent=2) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("input", type=Path)
    p.add_argument("out", type=Path)
    train_text(p.parse_args())
