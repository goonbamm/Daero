"""Assign meanings without any evaluation phrases. Seal only mechanically valid sets."""

import argparse
import itertools
import random
from pathlib import Path

from common import DATA, keys, read, save, validate, verify


def forms(repeat=0):
    rng = random.Random(23707 + repeat)
    targets = [
        [f, g, o, c, v]
        for f, g, o, (c, v) in itertools.product(
            ["시간", "무게", "금액", "점수"],
            [False, True],
            ["sum", "mean", "high"],
            [("none", 0), ("gt", 10), ("ge", 10), ("gt", 20), ("ge", 20)],
        )
    ]
    trained = set(keys())
    assert sum(tuple(x) not in trained for x in targets) == 24
    rng.shuffle(targets)
    # 8 positively held out combinations per author, 32 seen meanings.
    novel = [x for x in targets if tuple(x) not in trained]
    known = [x for x in targets if tuple(x) in trained]
    for i, letter in enumerate("abc"):
        rows = []
        for split, tasks in [
            ("positive", novel[i::3] + known[i::3]),
            ("near", [None] * 12),
            ("far", [None] * 8),
        ]:
            rng.shuffle(tasks)
            for j, target in enumerate(tasks):
                ix = len(rows) + i * 60
                rows.append(
                    {
                        "id": "seal" + chr(97 + repeat) + letter + str(ix).zfill(3),
                        "split": split,
                        "voice": ("F5", "M5")[(i + j) % 2],
                        "seed": 825000 + repeat * 200 + ix,
                        "target": target,
                    }
                )
        yield letter, rows


def main(args):
    sealed = []
    for letter, rows in forms(args.round):
        if args.seal is None:
            args.folder.mkdir(exist_ok=True, parents=True)
            save(rows, args.folder / f"{letter}.jsonl")
        else:
            completed = read(args.folder / f"written-{letter}.jsonl")
            for r, c in zip(rows, completed, strict=True):
                phrase = c.pop("text")
                if (
                    r != c
                    or not isinstance(phrase, str)
                    or not phrase.strip()
                    or len(phrase) > 65
                ):
                    raise ValueError(r["id"] + " invalid metadata or empty/long phrase")
                sealed.append({**r, "text": phrase})
    if args.seal:
        # No predictions, metrics or semantic screening. Duplicates go back to
        # the author for rewording prior to seeing a single test outcome.
        validate(sealed)
        for src in DATA.glob("holdout*.jsonl"):
            if src.resolve() != args.seal.resolve():
                verify(read(src) + sealed)
        if args.seal.exists():
            assert sealed == read(args.seal)
        else:
            save(sealed, args.seal)
        print("sealed", len(sealed))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path)
    p.add_argument("--round", type=int, default=0, choices=range(26))
    p.add_argument("--seal", type=Path)
    main(p.parse_args())
