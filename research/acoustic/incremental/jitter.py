"""A development-only timing perturbation. Same 120 phrases, no additional training data."""

import argparse
import time
from pathlib import Path

import numpy as np
from common import DATA, read, sha

# isort: split
from features import blocks, load
from zipstream import ZipStream


def generate(args):
    stream = ZipStream(args.model, decode=True)
    target = args.work / "jitter"
    target.mkdir(exist_ok=True, parents=True)
    rows = read(DATA / "dev.jsonl")
    start = time.process_time()
    for i, row in enumerate(rows):
        r = row["id"]
        raw = load(args.work / "wav" / (r + ".wav"))
        # Uniformly cover the phases of a 320 ms update. Simulate later stops.
        lead = 40 + (i % 4) * 80
        trail = [80, 240, 480][(i // 4) % 3]
        pcm = bytes(lead * 32) + raw + bytes(trail * 32)
        assert len(pcm) <= 14 * 32000
        dest = target / (r + ".npz")
        if dest.exists():
            with np.load(dest, allow_pickle=False) as d:
                assert str(d["hash"]) == sha(pcm)
            continue
        state = stream.stream(decode=True)
        tokens = []
        values = []
        for part in blocks(pcm):
            frames = state.accept(part)
            if len(frames):
                values.append(frames)
                tokens.append(state.text)
        n = sum(map(len, values))
        values.append(state.finish())
        tokens.append(state.text)
        # samples is the audible endpoint, excluding the artificial trailing silence.
        np.savez(
            dest,
            hash=sha(pcm),
            lead=lead,
            trail=trail,
            before=n,
            x=np.vstack(values),
            samples=(len(raw) // 2 + lead * 16),
            text=np.array(tokens),
        )
        if (i + 1) % 20 == 0:
            print(i + 1, round(time.process_time() - start, 2), flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("work", type=Path)
    generate(p.parse_args())
