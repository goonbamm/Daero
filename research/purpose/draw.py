"""Draw the primary test and its disjoint replication without seeing any system output.

Use: python3 research/purpose/draw.py --out <new-dir> [--seed <integer>]
Only the commitments go to stdout. Neither file is an input to training.
"""
import argparse
import hashlib
import json
from pathlib import Path
from random import Random
from secrets import randbits

HERE = Path(__file__).resolve().parent


def draw(seed):
    rng = Random(seed)
    rows = {name: [] for name in ("first", "second")}
    groups = json.loads((HERE / "briefs.json").read_text())
    assert [len(values) for values in groups.values()] == [6, 7, 7, 7, 7, 6]
    for group, buckets in groups.items():
        for variants in buckets:
            for name, task in zip(rows, rng.sample(sorted(variants), k=2)):
                rows[name].append(dict(group=group, task=task, meaning=variants[task]))
    assert len({(r["group"], r["task"]) for cases in rows.values() for r in cases}) == 80
    for name, cases in rows.items():
        rng.shuffle(cases)
        for i, row in enumerate(cases):
            row.update(id=name[0] + ("%02d" % (i + 1)),
                       speaker=["F3", "M3", "F5", "M5"][i % 4],
                       seed=rng.getrandbits(31), writing=rng.getrandbits(31))
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--seed", type=int)
    args = parser.parse_args()
    folder = args.out
    folder.mkdir(parents=True)
    seed = args.seed if args.seed is not None else randbits(128)
    (folder / "seed").write_text(str(seed) + "\n")
    for name, cases in draw(seed).items():
        file = folder / (name + ".briefs")
        file.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in cases))
        print(name, len(cases), hashlib.sha256(file.read_bytes()).hexdigest())
    print("seed", hashlib.sha256((folder / "seed").read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
