"""Use real incremental inference on cached Zipformer outputs. Development only."""

import argparse
import json
from pathlib import Path

import numpy as np
from development import ROOT
from splits import rows

# isort: split
from calibrate import table, timings
from live import Staged
from policy import estimates


def stream(utterances, cache, weights, *, guard=False):
    out = []
    for row in utterances:
        with np.load(cache / (row["id"] + ".npz"), allow_pickle=False) as f:
            x, n = f["x"], int(f["before"])
        chunks = [x[i : i + 8] for i in range(0, n, 8)] + [x[n:]]
        turn = weights.stream()
        update = turn.accept if guard else turn.advance
        out.append(np.stack([update(c) for c in chunks]))
    return out


def summarize(utterances, cache, folder):
    path = Staged(folder)
    policy = path.settings.policy
    seq = [estimates(z) for z in stream(utterances, cache, path.weights)]
    return table(utterances, seq, timings(utterances, cache), policy)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("work", type=Path)
    p.add_argument("--head", type=Path, default=ROOT.parent / "model")
    p.add_argument("--shift", action="store_true")
    a = p.parse_args()
    print(
        json.dumps(
            summarize(rows()[1], a.work / ("jitter" if a.shift else "cache"), a.head),
            indent=2,
        )
    )
