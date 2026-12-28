"""Summarize paired transfer results and verify all portable DOM observations."""

import argparse
import hashlib
import json
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "six"))
from audit import check_times, clean, close, environment_changes
from protocol import ARMS, HERE, PILOT, check_lock, loads, sha
from run import assignments, key, records
from stats import correct, distribution, paired
from suite import VERSION, WEIGHT_SHA

TARGETS = ("openui", "jsonRender", "a2ui")


def checked_score(g, item):
    s = item["score"]
    r = item["row"]
    assert s["passed"] == (s["reason"] == "pass")
    assert (
        not r.get("error")
        and all(s[k] for k in ("semantic", "initial", "stable", "numeric"))
    ) == s["passed"]
    # As in the main study, cross-check semantics and values in Python.
    if r.get("error"):
        assert not s["passed"]
    else:
        labels = r["labels"]
        assert len(labels) == 4
        ok = (
            all(
                re.search("".join(pattern.split()), clean(actual), re.IGNORECASE)
                for pattern, actual in zip([*g["roles"], g["out"]], labels, strict=True)
            )
            and len(set(labels[:3])) == 3
        )
        expected = [
            1,
            1,
            1,
            g["initial"],
            g["firstEdit"]["expected"],
            g["firstEdit"]["expected"],
            *g["expected"],
            g["expected"][-1],
            *g["expectedSingles"],
        ]
        received = [
            *r["initial"],
            r["initialResult"],
            *r["first"],
            *r["readings"],
            r["retained"],
            *r["singles"],
        ]
        assert s["passed"] == (
            ok
            and len(received) == len(expected)
            and all(map(close, received, expected))
        )


def summary(rows, ids, arm):
    selected = [rows[gid, arm] for gid in ids]
    return {
        "n": len(ids),
        "within": {
            str(t): sum(correct(row, t) for row in selected)
            for t in (1, 10, 15, 30, 60)
        },
        "final": sum(correct(row) for row in selected),
        "numeric": sum(
            not row["row"].get("error") and row["score"]["numeric"] for row in selected
        ),
        "firstMs": distribution(row.get("firstMs") for row in selected),
        "doneMs": distribution(row["doneMs"] for row in selected),
        "tokens": distribution(row["retokenized"] for row in selected),
        "actionMsOnPass": distribution(
            row["actionMs"] for row in selected if correct(row)
        ),
        "reason": dict(Counter(row["score"]["reason"] for row in selected)),
    }


def compare_speed(rows, ids):
    """Keep the inclusive 20% boundary exact in integer microseconds."""
    if not ids:
        return None, False

    def double_median(arm):
        times = sorted(round(rows[gid, arm]["doneMs"] * 1000) for gid in ids)
        return times[len(times) // 2] + times[(len(times) - 1) // 2]

    baseline = double_median("genlet")
    short = double_median("compact")
    assert baseline > 0 and short > 0
    return (baseline - short) / baseline, 5 * short <= 4 * baseline


def completed(history, schedule):
    """A missing footer or last receipt cannot create a positive decision."""
    rows = {}
    pending = None
    closed = history[-1]["event"] == "end"
    for r in history[1:-1] if closed else history[1:]:
        if pending is None:
            assert r["event"] == "begin" and key(r) == schedule[len(rows)]
            pending = key(r)
        else:
            assert r["event"] == "trial" and key(r) == pending
            rows[pending] = r
            pending = None
    if closed:
        assert history[-1]["trials"] == len(rows)
        assert history[-1]["planned"] == len(schedule)
        assert history[-1]["complete"] == (len(rows) == len(schedule))
        assert not pending or history[-1].get("failure")
    return rows, pending, closed


def report(path, replay, primary, other_host=False):
    goals = loads(HERE / "goals.json")
    by_id = {g["id"]: g for g in goals}
    history = list(records(path))
    check_times(history)
    h = history[0]
    assert h["mode"] == "generate" and h["lock"] == check_lock()
    assert h["renderer"]["environment"] == loads(HERE / "controls.json")["environment"]
    assert h["renderer"]["warmed"] == list(ARMS)
    prompts = loads(PILOT)
    for arm, (syntax, example) in prompts["formats"].items():
        system = "\n".join(
            [
                prompts["instruction"],
                syntax,
                "Example request:",
                prompts["example"],
                "Example answer:",
                example,
            ]
        )
        assert (
            h["model"]["prefixes"][arm]["sha256"]
            == hashlib.sha256(system.encode()).hexdigest()
        )
    assert (
        h["source"] == sha(primary)
        and h["model"]["weights"] == WEIGHT_SHA
        and h["model"]["version"] == VERSION
    )
    rows, pending, closed = completed(history, assignments(goals, ARMS))
    ordered = list(rows)
    for (gid, _), row in rows.items():
        assert hashlib.sha256(row["raw"].encode()).hexdigest() == row["sha256"]
        assert row["doneMs"] > 0 and row["checkedMs"] >= row["doneMs"]
        if row["actionMs"] is not None:
            assert row["doneMs"] <= row["actionMs"] <= row["checkedMs"]
        if row["firstMs"] is not None:
            assert 0 <= row["firstMs"] <= row["doneMs"]
        assert row["retokenized"] >= 0
        if correct(row):
            assert (
                row["finish"] == "stop"
                and row["doneMs"] <= row["actionMs"] <= row["checkedMs"]
            )
        checked_score(by_id[gid], row)
    n = len(rows) // len(ARMS)
    ids = list(by_id)[:n]
    outcomes = {arm: summary(rows, ids, arm) for arm in ARMS}
    baseline = outcomes["genlet"]
    short = outcomes["compact"]
    delta, fast = compare_speed(rows, ids)
    comparisons = {
        a: {
            "within15": paired(ids, rows, "compact", a, 15),
            "within30": paired(ids, rows, "compact", a, 30),
            "final": paired(ids, rows, "compact", a, None),
            "deltaDoneMs": distribution(
                rows[gid, "compact"]["doneMs"] - rows[gid, a]["doneMs"] for gid in ids
            ),
            "deltaTokens": distribution(
                rows[gid, "compact"]["retokenized"] - rows[gid, a]["retokenized"]
                for gid in ids
            ),
        }
        for a in ARMS
        if a != "compact"
    }
    report = {
        "lock": h["lock"],
        "source": sha(path),
        "closed": closed,
        "unanswered": pending,
        "stopReason": history[-1].get("failure") if closed else "interrupted",
        "unstarted": len(goals) * len(ARMS) - len(ordered) - int(pending is not None),
        "matchedGoals": n,
        "outsideMatched": ordered[n * len(ARMS) :],
        "byArm": outcomes,
        "relativeMedianReduction": delta,
        "targetMet": closed
        and n == 24
        and fast
        and short["final"] >= baseline["final"],
        "pairs": comparisons,
        "byComplexity": {
            str(k): {
                arm: summary(rows, [g for g in ids if by_id[g]["operations"] == k], arm)
                for arm in ARMS
            }
            for k in (2, 3, 4)
        },
    }
    if replay:
        history = list(records(replay))
        check_times(history)
        assert history[0]["source"] == report["source"]
        changed = environment_changes(h["renderer"], history[0]["renderer"], other_host)
        if other_host:
            report["changedEnvironmentKeys"] = changed
        assert history[0]["mode"] == "replay" and history[0]["lock"] == report["lock"]
        assert history[-1]["event"] == "end" and history[-1]["complete"]
        repeat = [r for r in history if r["event"] == "trial"]
        assert list(map(key, repeat)) == ordered
        assert history[-1]["trials"] == history[-1]["planned"] == len(ordered)
        diffs = []
        port = {a: [] for a in TARGETS}
        disagree = {a: [] for a in TARGETS}
        compiled = []
        for r in repeat:
            gid, arm = key(r)
            orig = rows[gid, arm]
            assert (
                orig["raw"] == r["raw"]
                and r["sha256"] == orig["sha256"]
                and orig["finish"] == r["finish"]
            )
            assert r["sameScore"] and r["score"] == orig["score"]
            assert r["sameObservation"] == (orig["row"] == r["row"])
            checked_score(by_id[gid], r)
            if not r["sameObservation"]:
                diffs.append([gid, arm])
            if arm == "compact" and gid in ids:
                if r["row"].get("stage") not in ("gate", "generation"):
                    compiled.append(gid)
                for target in TARGETS:
                    item = r["portable"][target]
                    checked_score(by_id[gid], item)
                    if correct(item):
                        port[target].append(gid)
                    if correct(item) != correct(orig):
                        disagree[target].append(gid)
        report.update(
            replay=sha(replay),
            rerunRows=len(repeat),
            observationDifferences=diffs,
            portable={
                "compiled": compiled,
                "passed": port,
                "differentVerdicts": disagree,
            },
        )
    return report


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("log", type=Path)
    p.add_argument("--primary", type=Path, required=True)
    p.add_argument("--replay", type=Path)
    p.add_argument(
        "--other-host",
        action="store_true",
        help="Allow and report changed replay browser and Node versions",
    )
    a = p.parse_args()
    print(
        json.dumps(
            report(a.log, a.replay, a.primary, a.other_host), indent=2, allow_nan=False
        )
    )
