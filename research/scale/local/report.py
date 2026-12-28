"""Analyze the fourth recording study separately, preserving previous outcomes."""

import argparse
import json
from collections import Counter
from datetime import datetime
from pathlib import Path

import study as s
from analyze import CUTOFF, overview, paired

TRIALS = s.HERE / "results/first.jsonl"
SUMMARY = TRIALS.with_name("summary.json")


def attempts(file=TRIALS, replicate=False):
    first, *history, last = [json.loads(x) for x in file.read_bytes().splitlines()]
    assert first["lock"] == s.verify() and first["replicate"] is replicate
    assert first["unit"] == "ns" and first["arms"] == list(s.ARMS)
    start, finish = map(datetime.fromisoformat, (first["started"], last["finished"]))
    assert start <= finish and (replicate or finish <= CUTOFF)
    assert last["event"] == "end" and len(history) == last["count"] == 320
    goals = {g["id"]: g for g in s.load()}
    data = {name: {} for name in s.ARMS}
    counts = Counter()
    order = [(tag, m) for tag, arms in s.schedule(goals.values()) for m in arms]
    for j, (row, (tag, m)) in enumerate(zip(history, order, strict=True)):
        assert (tag, m) == (row["id"], row["arm"]) and tag not in data[m]
        outcome = row["score"]["verdict"]
        assert type(row["ns"]) is int and row["ns"] > 0
        assert (row["prediction"] is None) == (outcome == "declined")
        if goals[tag].get("external"):
            assert outcome in ("declined", "emitted")
        else:
            assert outcome in ("pass", "wrong", "declined")
            counts[m, j % 4] += 1
        data[m][tag] = row
    assert len(counts) == 16 and set(counts.values()) == {16}
    return goals, data, first


def report(file=TRIALS, replicate=False):
    goals, data, first = attempts(file, replicate)
    pos = [k for k, g in goals.items() if not g.get("external")]
    neg = [k for k, g in goals.items() if g.get("external")]
    doubles = [k for k in pos if len(goals[k]["metrics"]) == 2]
    assert (len(pos), len(neg), len(doubles)) == (64, 16, 32)
    groups = {}
    for tag in pos:
        g = goals[tag]
        for k in (tag[0], s.kind(g), g["unit"], g["scope"], g["condition"] or "plain"):
            groups.setdefault(k, []).append(tag)
    models = {}
    for arm, rows in data.items():
        emitted = [k for k in neg if rows[k]["score"]["verdict"] == "emitted"]
        models[arm] = {
            "summary": overview(rows, pos),
            "unsupported": {"n": 16, "emitted": emitted, "declined": 16 - len(emitted)},
            "groups": {k: overview(rows, v) for k, v in groups.items()},
        }
    contrasts = {
        label: paired(data, old, new, keys)
        for label, old, new, keys in (
            ("primary", "published", "aligned", pos),
            ("shared", "plus", "pooled", pos),
            ("extra", "pooled", "aligned", pos),
            ("bothChanges", "plus", "aligned", pos),
            ("twoMetrics", "plus", "aligned", doubles),
        )
    }
    a, d = [models[k] for k in ("published", "aligned")]
    old, new = a["summary"], d["summary"]
    gates = {
        "atLeastEightMore": contrasts["primary"]["net"] >= 8,
        "noMoreWrong": new["wrong"] <= old["wrong"],
        "noMoreExternal": d["unsupported"]["declined"] >= a["unsupported"]["declined"],
        "medianBudget": new["timing"]["p50ms"] <= old["timing"]["p50ms"] + 1,
        "tailBudget": new["timing"]["p95ms"] <= old["timing"]["p95ms"] + 5,
    }
    return {
        "lock": first["lock"],
        "sha256": s.digest(file),
        "replicate": replicate,
        "environment": first["environment"],
        "models": models,
        "contrasts": contrasts,
        "eligibility": {**gates, "met": all(gates.values())},
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--replicate", type=Path)
    mode.add_argument("--check", action="store_true")
    a = p.parse_args()
    stats = report(a.replicate or TRIALS, a.replicate is not None)
    if a.check:
        assert stats == s.read(SUMMARY)
        print("Verified 320 original decisions, paired counts and latency samples.")
    else:
        print(json.dumps(stats, indent=2, ensure_ascii=False, allow_nan=False))
