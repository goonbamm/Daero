"""Small standard-library reader for Daero's conservative development subset.

No network, file writes, training or dependencies. Never pass groups to a model.
"""

import argparse
import hashlib
import json
from pathlib import Path


def fingerprint(buf):
    return hashlib.sha256(buf).hexdigest()


def verify(folder, *, boundary=False):
    folder = Path(folder)
    report = json.loads((folder / "manifest.json").read_bytes())
    required = {
        key + ".jsonl"
        for key in ("examples", "followups", "comparisons", "updates", "groups")
    }
    if boundary:
        required = {"boundary.jsonl", "groups.jsonl"}
    if set(report["files"]) != required:
        raise ValueError("Unexpected file set")
    for name, want in report["files"].items():
        if fingerprint((folder / name).read_bytes()) != want:
            raise ValueError("Checksum mismatch: " + name)
    return report


def load(folder, dataset="examples", holdout=0):
    """Return two lists (fit, development) for one task, omitting all fold metadata."""
    if type(holdout) is not int or holdout not in range(5):
        raise ValueError("holdout must be 0, 1, 2, 3 or 4")
    folder = Path(folder)
    report = verify(folder)
    if dataset == "boundary":
        folder = folder / "boundary"
        appendix = verify(folder, boundary=True)
        if appendix["primaryGroups"] != report["files"]["groups.jsonl"]:
            raise ValueError("Boundary task belongs to another split")
        report = appendix
    name = dataset + ".jsonl"
    if name not in report["files"] or dataset == "groups":
        raise ValueError("Unknown task")
    records = [
        json.loads(x) for x in (folder / "groups.jsonl").read_bytes().splitlines()
    ]
    rows = (folder / name).read_bytes().splitlines()
    index = [x for x in records if x["file"] == name]
    fit, dev = [], []
    for i, (row, info) in enumerate(zip(rows, index, strict=True), start=1):
        if info["line"] != i or info["sha256"] != fingerprint(row):
            raise ValueError("Wrong group at row " + str(i))
        (dev if info["fold"] == holdout else fit).append(json.loads(row))
    return fit, dev


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "folder", type=Path, nargs="?", default=Path(__file__).resolve().parent
    )
    cli.add_argument("--holdout", type=int, default=0)
    args = cli.parse_args()
    print("Development fold", args.holdout)
    tasks = ["examples", "followups", "updates", "comparisons"]
    if (args.folder / "boundary").exists():
        tasks.append("boundary")
    for name in tasks:
        a, b = load(args.folder, name, args.holdout)
        print(name, len(a), "fit /", len(b), "development")
