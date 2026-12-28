"""First attempts, paired gains, failures and time to compiled program."""

import argparse
import json
import math
from collections import Counter
from datetime import datetime
from pathlib import Path
from statistics import median

import prepare as s

TRIALS = s.HERE / "results" / "first.jsonl"
SUMMARY = TRIALS.with_name("summary.json")
CUTOFF = datetime.fromisoformat("2026-12-28T23:12:35+00:00")
STATES = ("pass", "wrong", "declined")


def times(values):
    assert values and all(type(x) is int and x > 0 for x in values)
    return {
        "n": len(values),
        "p50ms": median(values) / 1e6,
        "p95ms": sorted(values)[math.ceil(0.95 * len(values)) - 1] / 1e6,
    }


def exact(w, l):
    n = w + l
    return min(1, 2 * sum(math.comb(n, x) for x in range(min(w, l) + 1)) / 2**n)


def attempts(file, replicate=False):
    lock = s.verify()
    header, *rows, end = [json.loads(line) for line in file.read_bytes().splitlines()]
    assert (
        header["lock"] == lock
        and header["unit"] == "ns"
        and header["replicate"] is replicate
    )
    assert header["arms"] == list(s.ARMS)
    start = datetime.fromisoformat(header["started"])
    stop = datetime.fromisoformat(end["finished"])
    assert start <= stop and (replicate or stop <= CUTOFF)
    assert len(rows) == end["count"] == 320 and end["event"] == "end"
    goals = {g["id"]: g for g in s.load()}
    order = [(tag, a) for tag, arms in s.schedule(goals.values()) for a in arms]
    assert len(set(order)) == len(order)
    assert order == [(r["id"], r["arm"]) for r in rows]
    data = {a: {} for a in s.ARMS}
    positions = {a: Counter() for a in s.ARMS}
    for i, r in enumerate(rows):
        assert type(r["ns"]) is int and r["ns"] > 0
        tag, a = r["id"], r["arm"]
        outcome = r["score"]["verdict"]
        assert (r["prediction"] is None) == (outcome == "declined")
        if goals[tag].get("external"):
            assert outcome in ("emitted", "declined")
        else:
            assert outcome in STATES
            positions[a][i % 4] += 1
        data[a][tag] = r
    for v in positions.values():
        assert v == dict.fromkeys(range(4), 16)
    return goals, data, header


def overview(rows, keys):
    counts = Counter(rows[k]["score"]["verdict"] for k in keys)
    assert len(keys) == sum(counts[state] for state in STATES)
    errors = Counter(
        rows[k]["score"]["reason"]
        for k in keys
        if rows[k]["score"]["verdict"] == "wrong"
    )
    return {
        "n": len(keys),
        **{state: counts[state] for state in STATES},
        "byReason": dict(sorted(errors.items())),
        "timing": times([rows[k]["ns"] for k in keys]),
    }


def paired(data, baseline, new, keys):
    edge = {v: {w: [] for w in STATES} for v in STATES}
    for k in keys:
        x, y = [data[a][k]["score"]["verdict"] for a in (baseline, new)]
        edge[x][y].append(k)
    win = sum(len(edge[x]["pass"]) for x in STATES[1:])
    loss = sum(len(edge["pass"][x]) for x in STATES[1:])
    return {
        "from": baseline,
        "to": new,
        "gained": win,
        "lost": loss,
        "net": win - loss,
        "exactP": exact(win, loss),
        "transitions": edge,
    }


def report(file=TRIALS, replicate=False):
    goals, data, header = attempts(file, replicate)
    pos = [k for k, g in goals.items() if not g.get("external")]
    neg = [k for k, g in goals.items() if g.get("external")]
    assert (len(pos), len(neg)) == (64, 16)
    stats = {}
    groups = {}
    for k in pos:
        g = goals[k]
        for key in (s.kind(g), k[0], g["unit"], g["scope"], g["condition"] or "plain"):
            groups.setdefault(key, []).append(k)
    for name, rows in data.items():
        emitted = [k for k in neg if rows[k]["score"]["verdict"] == "emitted"]
        stats[name] = {
            "summary": overview(rows, pos),
            "unsupported": {
                "n": len(neg),
                "emitted": emitted,
                "declined": len(neg) - len(emitted),
            },
            "groups": {k: overview(rows, v) for k, v in groups.items()},
        }
    contrasts = {
        name: paired(data, left, right, pos)
        for name, left, right in (
            ("primary", "published", "plus"),
            ("sameData", "published", "corpus"),
            ("phrases", "corpus", "plus"),
            ("selector", "published", "projected"),
        )
    }
    a, d = [stats[k] for k in ("published", "plus")]
    old, new = a["summary"], d["summary"]
    gates = {
        "atLeastEightMore": new["pass"] >= old["pass"] + 8,
        "noMoreWrong": new["wrong"] <= old["wrong"],
        "noMoreExternal": d["unsupported"]["declined"] >= a["unsupported"]["declined"],
        "medianBudget": new["timing"]["p50ms"] <= old["timing"]["p50ms"] + 1,
        "tailBudget": new["timing"]["p95ms"] <= old["timing"]["p95ms"] + 5,
    }
    return {
        "lock": header["lock"],
        "sha256": s.digest(file),
        "replicate": replicate,
        "environment": header["environment"],
        "models": stats,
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
        print(
            "Verified all 320 first attempts, paired scores, rejection counts and elapsed times."
        )
    else:
        print(json.dumps(stats, indent=2, ensure_ascii=False, allow_nan=False))
