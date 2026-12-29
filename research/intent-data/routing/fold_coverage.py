"""Describe the actual five held-out sets without training or changing the split.

Each required result counts once. The comparison is against the other four
folds only. It is not a claim of semantic novelty or prior model exposure.
"""

import hashlib
import json
import statistics
import sys
from collections import Counter
from pathlib import Path

from load_data import load, verify


def records(p):
    return [json.loads(s) for s in p.read_bytes().splitlines()]


def vocabulary(items, key):
    return {token for item in items for token in item[key]}


def first_turn(rows):
    return {item["input"] for item in rows}


def describe(root):
    folder = root / "conservative"
    report = verify(folder)
    groups = records(folder / "groups.jsonl")
    mapping = {}
    for entry in groups:
        k, v = entry["root"], entry["fold"]
        if mapping.setdefault(k, v) != v:
            raise ValueError("One scenario belongs to multiple folds")
    raw = root / "train" / "profiles.jsonl"
    want = json.loads((root / "profile-report.json").read_bytes())["train"]["sha256"]
    if hashlib.sha256(raw.read_bytes()).hexdigest() != want:
        raise ValueError("Wrong profile table")
    all_cases = [r for r in records(raw) if r["root"] in mapping]
    assert len(all_cases) == len(mapping) * 2
    assert len({r["core"] for r in all_cases}) == report["projections"]
    assert len({(r["root"], r["side"]) for r in all_cases}) == len(all_cases)
    per_fold, outputs = [], []
    for k, size in enumerate(report["folds"]):
        fit = [r for r in all_cases if mapping[r["root"]] != k]
        val = [r for r in all_cases if mapping[r["root"]] == k]
        assert len(val) == 2 * size
        assert {x["core"] for x in val}.isdisjoint(x["core"] for x in fit)
        seen_ops = vocabulary(fit, "operations")
        seen_edges = vocabulary(fit, "edges")
        a, b = load(folder, "examples", k)
        assert first_turn(a).isdisjoint(first_turn(b))
        assert len(first_turn(b)) == size * 8
        labels = {x["target"]["missing"] for x in a if x["target"]["action"] == "limit"}
        missing = [
            x["target"]["missing"] for x in b if x["target"]["action"] == "limit"
        ]
        assert len(missing) == size
        hist = Counter()
        for row in val:
            ops = sorted(set(row["operations"]) - seen_ops)
            links = sorted(set(row["edges"]) - seen_edges)
            if row["ambiguous"]:
                group = "unresolved"
            elif ops:
                group = "newOperation"
            elif links:
                group = "newConnection"
            else:
                group = "knownParts"
            hist[group] += 1
            outputs.append(
                {
                    "fold": k,
                    "root": row["root"],
                    "side": row["side"],
                    "group": group,
                    "operationsOutsideFit": ops,
                    "linksOutsideFit": links,
                }
            )
        per_fold.append(
            {
                "fold": k,
                "roots": size,
                "programs": len(val),
                "categories": dict(sorted(hist.items())),
                "operationsOutsideFit": sorted(
                    vocabulary(val, "operations") - seen_ops
                ),
                "limitRowsWithoutExactTag": sum(x not in labels for x in missing),
            }
        )
    rows = (folder / "examples.jsonl").read_bytes().splitlines()
    examples = [json.loads(x) for x in rows]
    lengths = {}
    for category in ("build", "ask", "limit"):
        xs = [r["input"] for r in examples if r["target"]["action"] == category]
        lengths[category] = {
            "n": len(xs),
            "medianCharacters": statistics.median(map(len, xs)),
        }
    assert len(outputs) == len(all_cases)
    block = "".join(
        json.dumps(x, ensure_ascii=False, separators=(",", ":")) + "\n" for x in outputs
    )
    (root / "routing" / "coverage.jsonl").write_bytes(block.encode())
    stats = {
        "reference": "other four folds in conservative only",
        "categories": dict(sorted(Counter(x["group"] for x in outputs).items())),
        "limitRowsWithoutExactTag": sum(
            x["limitRowsWithoutExactTag"] for x in per_fold
        ),
        "lengths": lengths,
        "folds": per_fold,
        "sha256": hashlib.sha256(block.encode()).hexdigest(),
    }
    (root / "routing" / "coverage-report.json").write_bytes(
        (json.dumps(stats, indent=2) + "\n").encode()
    )
    return stats


if __name__ == "__main__":
    print(describe(Path(sys.argv[1])))
