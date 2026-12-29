"""Causal encoder features for fitting only. Test runs read PCM, never this cache."""

import argparse
import hashlib
import time
import wave
from pathlib import Path

import numpy as np
from corpus import read
from zipstream import BLOCK, RATE, ZipStream


def load(path):
    with wave.open(str(path), "rb") as w:
        assert (
            w.getframerate() == RATE and w.getnchannels() == 1 and w.getsampwidth() == 2
        )
        return w.readframes(w.getnframes())


def blocks(pcm):
    for i in range(0, len(pcm), BLOCK * 2):
        yield pcm[i : i + 2 * BLOCK].ljust(2 * BLOCK, b"\0")


def features(model, pcm):
    st = model.stream()
    updates = [st.accept(b) for b in blocks(pcm)]
    before = sum(map(len, updates))
    return np.vstack([*updates, st.finish()]), before


def main():
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("folder", type=Path)
    p.add_argument("cache", type=Path)
    p.add_argument("goals", nargs="+", type=Path)
    args = p.parse_args()
    model = ZipStream(args.model)
    args.cache.mkdir(parents=True, exist_ok=True)
    start = time.perf_counter()
    rows = [
        r
        for f in args.goals
        for r in read(f)
        if r["split"] in ("train", "dev", "negative")
    ]
    for i, r in enumerate(rows, 1):
        raw = load(args.folder / (r["id"] + ".wav"))
        digest = hashlib.sha256(raw).hexdigest()
        target = args.cache / (r["id"] + ".npz")
        if target.exists():
            with np.load(target) as saved:
                assert saved["sha256"] == digest
            continue
        x, before = features(model, raw)
        np.savez(target, x=x, before=before, sha256=digest)
        if i % 25 == 0 or i == 1 or i == len(rows):
            print(
                i, len(rows), x.shape, round(time.perf_counter() - start, 3), flush=True
            )


if __name__ == "__main__":
    main()
