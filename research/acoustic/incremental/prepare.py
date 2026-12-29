"""Build train/development speech features. Evaluation audio never enters this cache."""

import argparse
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from common import read, sha, verify

# common puts the parent acoustic scripts on the import path.
# isort: split
import synthesize
from features import features, load
from zipstream import ZipStream


def setup(root, tts, model):
    global folder, encoder, signature
    folder = root
    encoder = ZipStream(model)
    synthesize.init(tts)
    signature = sha(next(model.glob("encoder*.int8.onnx")).read_bytes())


def process(row):
    import json

    key = row["id"]
    tag = sha(json.dumps([signature, row], sort_keys=True).encode())
    out = folder / "cache" / (key + ".npz")
    if out.exists():
        with np.load(out, allow_pickle=False) as f:
            assert str(f["tag"]) == tag, "Use a fresh cache"
        return 0
    audio = folder / "wav" / (key + ".wav")
    meta = audio.with_suffix(".id")
    if audio.exists():
        assert meta.read_text() == tag, "Unexpected audio fixture"
    else:
        meta.write_text(tag)
        synthesize.synth((row, folder / "wav"))
    pcm = load(audio)
    assert 0 < len(pcm) <= 14 * 32000, key
    x, before = features(encoder, pcm)
    part = out.with_suffix(".part.npz")
    np.savez(part, tag=tag, sha256=sha(pcm), x=x, before=before, samples=len(pcm) // 2)
    part.replace(out)
    return len(pcm) / 32000


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("tts", type=Path)
    p.add_argument("folder", type=Path)
    p.add_argument("manifests", nargs="+", type=Path)
    p.add_argument("--jobs", type=int, choices=[1, 2, 3, 4], default=2)
    a = p.parse_args()
    rows = [r for path in a.manifests for r in read(path)]
    verify(rows)
    assert all(
        r["split"] in ("train", "negative", "dev", "calib") and r["voice"][1] in "1234"
        for r in rows
    )
    for name in ["wav", "cache"]:
        (a.folder / name).mkdir(parents=True, exist_ok=True)
    t = time.monotonic()
    seconds = 0
    with ProcessPoolExecutor(
        max_workers=a.jobs, initializer=setup, initargs=(a.folder, a.tts, a.model)
    ) as pool:
        for i, d in enumerate(pool.map(process, rows), 1):
            seconds += d
            if i == 1 or i % 25 == 0 or i == len(rows):
                print(
                    i,
                    len(rows),
                    round(seconds, 2),
                    round(time.monotonic() - t, 2),
                    flush=True,
                )
