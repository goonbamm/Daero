"""Training, calibration and time-shift control. No holdout is read here."""

import argparse
from pathlib import Path

import numpy as np
from development import ROOT

# isort: split
from common import DATA, kept, keys, read, sha, verify


def rows(*, intermediate=False):
    replacements = (
        read(DATA / "grow.jsonl")[:576]
        if intermediate
        else read(ROOT / "data/implicit.jsonl")
    )
    train = (
        kept()
        + replacements
        + read(DATA / "contrast.jsonl")
        + read(DATA / "extension.jsonl")
        + read(ROOT / "data/situations.jsonl")
    )
    dev = read(ROOT / "data/dev.jsonl")
    verify(train, True)
    verify(train + dev)
    for items, n, positives in [(train, 4976, 3216), (dev, 144, 96)]:
        assert len(items) == n
        values = [tuple(x["target"]) for x in items if x["target"]]
        assert len(values) == positives and set(values) == set(keys())
    assert all(r["split"] == "dev" and r["voice"] in ("F4", "M4") for r in dev)
    return train, dev


def shifted(model, work):
    from features import features, load
    from zipstream import ZipStream

    stream = ZipStream(model)
    out = work / "jitter"
    out.mkdir(exist_ok=True, parents=True)
    for i, r in enumerate(rows()[1]):
        raw = load(work / "wav" / (r["id"] + ".wav"))
        lead = 40 + (i % 4) * 80
        trail = [80, 240, 480][(i // 4) % 3]
        pcm = bytes(lead * 32) + raw + bytes(trail * 32)
        assert len(pcm) <= 14 * 32000
        path = out / (r["id"] + ".npz")
        if path.exists():
            with np.load(path, allow_pickle=False) as d:
                assert str(d["hash"]) == sha(pcm)
            continue
        x, n = features(stream, pcm)
        np.savez(
            path,
            hash=sha(pcm),
            lead=lead,
            trail=trail,
            before=n,
            x=x,
            samples=len(raw) // 2 + lead * 16,
        )
        if (i + 1) % 24 == 0:
            print(i + 1, flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("work", type=Path)
    a = p.parse_args()
    shifted(a.model, a.work)
