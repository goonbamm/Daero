"""Cache only the completed second trial and its read-speech control for diagnostics."""

import argparse
import gzip
import json
from pathlib import Path

import numpy as np
from paths import CONTEXT

# isort: split
from common import read, sha
from features import features, load
from negatives import select
from zipstream import ZipStream


def build(a):
    model = ZipStream(a.zipformer)
    a.out.mkdir(exist_ok=True, parents=True)

    def put(key, pcm):
        dest = a.out / (key + ".npz")
        if dest.exists():
            with np.load(dest, allow_pickle=False) as cached:
                assert str(cached["hash"]) == sha(pcm)
            return
        x, n = features(model, pcm)
        np.savez(dest, x=x, before=n, samples=len(pcm) // 2, hash=sha(pcm))

    results = CONTEXT / "results"
    previous = json.loads((results / "fleurs.json").read_text())
    for i, (digest, raw) in enumerate(select(a.archive, 64)):
        assert previous["rows"][i]["clip"] == digest
        put("read" + str(i), raw)
    with gzip.open(results / "runs.jsonl.gz") as f:
        digests = {r["id"]: r["sha256"] for r in map(json.loads, f)}
    for item in read(CONTEXT / "data/holdout.jsonl"):
        key = item["id"]
        raw = load(a.wav / (key + ".wav"))
        assert digests[key] == sha(raw)
        put(key, raw)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for key in ("zipformer", "wav", "archive", "out"):
        p.add_argument(key, type=Path)
    build(p.parse_args())
