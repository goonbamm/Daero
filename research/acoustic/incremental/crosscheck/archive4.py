"""Build the just-retired fourth cache. Never used in the original trial."""

import argparse
import gzip
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from common import read, sha
from features import features, load
from zipstream import ZipStream


def run(a):
    scope = HERE.parent / "scope"
    a.out.mkdir(parents=True, exist_ok=True)
    model = ZipStream(a.zipformer)
    with gzip.open(scope / "results/runs.jsonl.gz") as f:
        reference = {r["id"]: r["sha256"] for r in map(json.loads, f)}
    docs = read(scope / "data/holdout.jsonl")
    assert len(docs) == len(reference) == 180
    for i, doc in enumerate(docs, 1):
        key = doc["id"]
        pcm = load(a.wav / (key + ".wav"))
        out = a.out / (key + ".npz")
        assert sha(pcm) == reference[key]
        if out.exists():
            with np.load(out, allow_pickle=False) as previous:
                assert str(previous["hash"]) == reference[key]
        else:
            x, n = features(model, pcm)
            np.savez(out, x=x, before=n, samples=len(pcm) // 2, hash=reference[key])
        if i % 30 == 0:
            print(i, flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for key in ("zipformer", "wav", "out"):
        p.add_argument(key, type=Path)
    run(p.parse_args())
