"""Disjoint calibration for the follow-up. Only the 96 training meanings may appear."""

import argparse
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from common import DATA, keys, normal, old_prompts, read, save, verify


def existing():
    return old_prompts() + [
        r
        for f in ("grow", "contrast", "extension", "dev", "holdout")
        for r in read(DATA / (f + ".jsonl"))
    ]


def assignments():
    gen = random.Random(773964)
    tasks = keys()
    gen.shuffle(tasks)
    for j, letter in enumerate("xy"):
        rows = []
        for i, k in enumerate(tasks[j::2] + [None] * 24):
            rows.append(
                {
                    "id": f"calib{letter}{i:03}",
                    "voice": ("F4", "M4")[(i + j) % 2],
                    "split": "dev",
                    "seed": 941000 + j * 100 + i,
                    "target": list(k) if k else None,
                }
            )
        yield letter, rows


def seal(folder, dest=None):
    result = []
    for letter, rows in assignments():
        if dest is None:
            folder.mkdir(exist_ok=True, parents=True)
            save(rows, folder / f"{letter}.jsonl")
            continue
        for a, b in zip(rows, read(folder / f"new-{letter}.jsonl"), strict=True):
            text = b.pop("text")
            assert a == b and 4 < len(normal(text)) <= 58, a["id"]
            result.append({**a, "text": text})
    if dest is not None:
        verify(existing() + result)
        save(result, dest)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path)
    p.add_argument("--seal", type=Path)
    a = p.parse_args()
    seal(a.folder, a.seal)
