"""Post-hoc decision overlap. No alternate route was timed or entered in a gate."""

import gzip
import json
from collections import Counter
from pathlib import Path


def read(path):
    return json.loads(path.read_text())


def inspection(root):
    targets = {
        x["id"]: x["target"]
        for x in map(json.loads, (root / "data/holdout.jsonl").read_text().splitlines())
    }
    rows = []
    with gzip.open(root / "results/runs.jsonl.gz") as f:
        for row in map(json.loads, f):
            final = {r["mode"]: r["events"][-1] for r in row["runs"]}
            proposal = final["staged"]["prediction"]
            target = targets[row["id"]]
            if proposal is not None:
                rows.append(
                    (
                        row["id"],
                        "outside"
                        if not target
                        else "correct"
                        if target == proposal
                        else "incorrect",
                        final,
                    )
                )
    overlaps = {}
    for mode in ("joint", "lexical"):
        counts = Counter()
        for _, status, final in rows:
            if final[mode]["prediction"] == final["staged"]["prediction"]:
                counts[status] += 1
        overlaps[mode] = counts
    return {"proposed": Counter(v for _, v, _ in rows), "sameFinalPlan": overlaps}, rows


def main(root):
    overlaps = {}
    for path in [root.parent / "context", root.parent / "agreement", root]:
        overlaps[path.name], rows = inspection(path)
    peak = read(root / "results/contrast.json")["cases"]
    values = {k: peak[k]["peak"] for k, _, _ in rows}
    correct = [values[k] for k, status, _ in rows if status == "correct"]
    false = sorted(
        (values[k] for k, status, _ in rows if status == "outside"), reverse=True
    )
    costs = []
    for i, p in enumerate(false):
        costs.append(
            {
                "atLeastThisManyBlocked": i + 1,
                "correctBlocked": sum(v >= p for v in correct),
                "remainingCorrect": sum(v < p for v in correct),
            }
        )
    # All figures below describe already observed outcomes. A decision threshold
    # fitted to these errors would invalidate this trial as a holdout.
    return {"postHoc": True, "overlap": overlaps, "fourthRiskOrder": costs}


if __name__ == "__main__":
    print(json.dumps(main(Path(__file__).resolve().parent), indent=2))
