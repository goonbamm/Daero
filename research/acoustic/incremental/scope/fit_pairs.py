"""Learn local incompatibility cues from paired audio. No language front end.

The two members of a pair always share the nuisance context. The ranking
ablation keeps the architecture, initialization, order, and all examples.
A random existing supported utterance in each triplet discourages spurious
rejections on the much larger, differently phrased original distribution.
"""

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch
from adjacent import ROOT
from torch import nn
from torch.nn import functional as F

# isort: split
from common import read, sha, verify
from guard_train import Corpus, Detector, evaluate
from splits import rows


def pairs():
    pool = read(ROOT / "data/pairs.jsonl")
    fit = [r for r in pool if r["split"] != "dev"]
    dev = [r for r in pool if r["split"] == "dev"]
    assert len(pool) == 960 and len(fit) == 768 and len(dev) == 192
    for subset in (fit, dev):
        for a, b in zip(subset[::2], subset[1::2], strict=True):
            assert a["target"] and b["target"] is None
            assert (a["voice"], a["family"]) == (b["voice"], b["family"])
    return fit, dev


def triplets(train, n_pairs):
    # Each epoch covers every pair and an independent sample without
    # replacement of existing positives. Every batch has complete pairs.
    old = torch.randperm(len(train.x) - 2 * n_pairs)[:n_pairs] + 2 * n_pairs
    yes = torch.randperm(n_pairs) * 2
    index = torch.stack([yes, yes + 1, old], dim=1)
    length = train.length[index].max(dim=1).values
    chunks = index[(length + torch.rand(n_pairs) * 30).argsort()].split(20)
    for j in torch.randperm(len(chunks)):
        indices = chunks[j].flatten()
        x = nn.utils.rnn.pad_sequence([train.x[i] for i in indices], batch_first=True)
        yield x, train.length[indices], indices


def labels(records, classes):
    y = torch.zeros((len(records), 1 + len(classes)))
    for n, r in enumerate(records):
        if r["target"] is None:
            y[n, 0] = 1
            y[n, 1 + classes.index(r["family"])] = 1
    return y


def measure(model, dev):
    metrics, series = evaluate(model, dev)
    final = np.array([series[x["id"]][-1] for x in dev.rows])
    positive, negative = final[::2], final[1::2]
    assert len(positive) == len(negative) == 96
    return {
        **metrics,
        "ordered": int((negative > positive).sum()),
        "both": int(((negative > 0) & (positive <= 0)).sum()),
    }, series


def fit(a):
    assert not a.output.exists()
    torch.manual_seed(a.seed)
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    base, regular = rows()
    supported = [r for r in base if r["target"] is not None]
    training, development = pairs()
    classes = sorted({r["family"] for r in training})
    assert len(classes) == 12
    verify(base + training, True)
    verify(base + regular + training + development)
    train = Corpus(training + supported, a)
    dev = Corpus(development, a, train.stats)
    old = Corpus(regular, a, train.stats)
    hashes = {**train.hashes, **dev.hashes, **old.hashes}
    assert (
        len(hashes)
        == len(set(hashes.values()))
        == len(training) + len(supported) + len(regular) + len(development)
    )
    y = labels(train.rows, classes)
    # Only exact pair annotations enter the new loss. Ignore Corpus' older tags.
    net = Detector(40, y.shape[1])
    count = sum(x.numel() for x in net.parameters())
    assert 267312 + count <= 300000
    a.output.mkdir(parents=True)
    opt = torch.optim.AdamW(net.parameters(), lr=0.003, weight_decay=0.015)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, a.epochs, eta_min=0.0003)
    series = []
    started = time.process_time()
    weight = torch.tensor([2.0, *([6.0] * len(classes))])
    for epoch in range(1, a.epochs + 1):
        net.train()
        for x, n, i in triplets(train, len(training) // 2):
            # Slight changes in padding teach tolerance to a compact flush.
            lengths = (n - torch.randint(0, 5, n.shape)).clamp_min(4)
            logits = net(x, lengths)
            bce = F.binary_cross_entropy_with_logits(
                logits, y[i], pos_weight=weight, reduction="none"
            )
            p = logits[:, 0].reshape(-1, 3)
            rank = F.softplus(2 + p[:, 0] - p[:, 1]).mean()
            loss = bce[:, 0].mean() + 2.5 * bce[:, 1:].mean() + a.rank * rank
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 2.0)
            opt.step()
        sched.step()
        if epoch % 4 == 0 or epoch == a.epochs:
            metrics, scores = measure(net, dev)
            entry = {
                "epoch": epoch,
                **metrics,
                "cpuSec": round(time.process_time() - started, 2),
            }
            series.append(entry)
            print(entry, flush=True)
    # Fixed last epoch, including in the ablation. The original dev
    # series are exported only to check NumPy streaming parity.
    _, old_scores = evaluate(net, old)
    np.savez(
        a.output / "guard.npz",
        **{k: v.numpy() for k, v in net.state_dict().items()},
        center=train.stats[0].numpy(),
        scale=train.stats[1].numpy(),
    )
    np.savez(a.output / "dev.npz", **old_scores)
    np.savez(a.output / "contrast.npz", **scores)
    info = {
        "type": "pairs",
        "classes": classes,
        "seed": a.seed,
        "width": 40,
        "train": len(train.rows),
        "positivesFromBase": len(supported),
        "pairs": len(training) // 2,
        "parameters": count,
        "rank": a.rank,
        "epochs": a.epochs,
        "history": series,
        "pcm": sha(json.dumps(hashes, sort_keys=True).encode()),
        "sha256": sha((a.output / "guard.npz").read_bytes()),
    }
    (a.output / "history.json").write_text(json.dumps(info, indent=2) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for field in ("old", "work", "output"):
        p.add_argument(field, type=Path)
    p.add_argument("--rank", choices=[0.0, 0.5], type=float, default=0.5)
    p.add_argument("--seed", type=int, default=17531)
    p.add_argument("--epochs", type=int, default=32)
    fit(p.parse_args())
