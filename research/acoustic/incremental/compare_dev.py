"""Replay the published direct head on development caches, excluding test audio."""

import json
from pathlib import Path

import numpy as np
from common import BASE, DATA, read
from head import Head


def compare(cache):
    head = Head(BASE / "model/direct.npz")
    n = outside = hits = correct_last = early = wrong = clean = false = (
        outside_draft
    ) = 0
    for row in read(DATA / "dev.jsonl"):
        with np.load(cache / (row["id"] + ".npz"), allow_pickle=False) as f:
            stream = head.stream()
            end = int(f["before"])
            x = f["x"]
            duration = float(f["samples"]) / 16
        keys = [stream.accept(x[i : i + 8])[0] for i in range(0, end, 8)]
        final = stream.accept(x[end:], True)[0]
        gold = row["target"]
        if gold is None:
            outside += 1
            false += final is not None
            outside_draft += any(k is not None for k in keys)
            continue
        n += 1
        bad = any(k and k != gold for k in keys)
        wrong += bad
        if final == gold:
            hits += 1
            correct_last += bool(keys and keys[-1] == gold)
            for i in reversed(range(len(keys))):
                if keys[i] != gold:
                    break
                if 480 + i * 320 + 40 < duration:
                    early += 1
                    clean += not bad
                    break
    return {
        "name": "v1",
        "n": n,
        "final": hits,
        "beforeFlush": correct_last,
        "early40": early,
        "clean40": clean,
        "wrong": wrong,
        "outside": outside,
        "false": false,
        "outsideDraft": outside_draft,
    }


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    print(json.dumps(compare(parser.parse_args().cache), indent=2))
