"""Compute the predeclared endpoints from locked JSONL, without model dependencies."""

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from math import ceil, comb, isfinite
from pathlib import Path
from statistics import mean, median

from run import assignments, key, records
from suite import ARMS, SMALL, VERSION, WEIGHT_SHA, cases, sha, verify

EXTERNAL = ("openui", "jsonRender", "a2ui")
BUDGETS = (1, 10, 30, 60)


def distribution(values):
    xs = sorted(v for v in values if v is not None)
    return {
        "n": len(xs),
        "p50": median(xs) if xs else None,
        "p95": xs[ceil(len(xs) * 0.95) - 1] if xs else None,
    }


def correct(row, seconds=None):
    return row["score"]["passed"] and (
        seconds is None or row["actionMs"] <= 1000 * seconds
    )


def exact_p(wins, losses):
    n = wins + losses
    return min(1.0, 2 * sum(comb(n, i) for i in range(min(wins, losses) + 1)) / (2**n))


def holm(ps):
    ordered = sorted(ps, key=ps.get)
    previous = 0.0
    result = {}
    for i, k in enumerate(ordered):
        previous = min(1.0, max(previous, (len(ordered) - i) * ps[k]))
        result[k] = previous
    return result


def paired(ids, rows, left, right, seconds):
    wins, losses, both, neither = [], [], [], []
    for gid in ids:
        x, y = (correct(rows[gid, arm], seconds) for arm in (left, right))
        (both if x and y else wins if x else losses if y else neither).append(gid)
    return {
        "gap": len(wins) - len(losses),
        "wins": wins,
        "losses": losses,
        "both": both,
        "neither": neither,
        "exactP": exact_p(len(wins), len(losses)),
    }


def results(arm, ids, rows):
    chosen = [rows[gid, arm] for gid in ids]
    return {
        "n": len(chosen),
        "within": {str(s): sum(correct(x, s) for x in chosen) for s in BUDGETS},
        "final": sum(correct(x) for x in chosen),
        "byLabel": sum(x["score"]["byLabel"] for x in chosen),
        "numerical": sum(
            x["score"]["numeric"] and not x["row"].get("error") for x in chosen
        ),
        "reason": dict(Counter(x["score"]["reason"] for x in chosen)),
        "firstMs": distribution(x.get("firstMs") for x in chosen),
        "doneMs": distribution(x.get("doneMs") for x in chosen),
        "tokens": distribution(x.get("retokenized") for x in chosen),
        "actionMsOnPass": distribution(x["actionMs"] for x in chosen if correct(x)),
        "checkedMsAll": distribution(x.get("checkedMs") for x in chosen),
    }


def matched(left, right, ids, rows, families):
    active = paired(ids, rows, left, right, 30)
    final = paired(ids, rows, left, right, None)
    diffs = {}
    byFamily = {}
    for group, subset in families.items():
        a = paired(subset, rows, left, right, 30)
        byFamily[group] = {"total": len(subset), "gap": a["gap"]}
        diffs[group] = a["gap"] / len(subset)
    # Equal weights per formula, plus request-weighted gaps after leaving
    # each whole formula out. Neither estimates the population of real apps.
    both = final["both"]
    diff = [rows[g, left]["actionMs"] - rows[g, right]["actionMs"] for g in both]
    return {
        "within30": active,
        "final": final,
        "pairedActionMs": {
            a: distribution(rows[g, a]["actionMs"] for g in both) for a in (left, right)
        },
        "pairedDeltaMs": distribution(diff),
        "byFamily30": byFamily,
        "macroGap30": mean(diffs.values()) if diffs else None,
        "leaveOneFamilyOut30": {
            k: active["gap"] - v["gap"] for k, v in byFamily.items()
        },
        "practical": len(ids) == 48 and active["gap"] >= 5 and final["gap"] >= 0,
    }


def analyze(goals, arms, rows):
    ids = [g["id"] for g in goals]
    left = arms[0]
    grouped = {}
    for field in ("category", "family", "author"):
        buckets = defaultdict(list)
        for g in goals:
            buckets[g["id"][0] if field == "author" else g[field]].append(g["id"])
        grouped[field] = buckets
    summary = {a: results(a, ids, rows) for a in arms}
    cuts = {}
    for field, buckets in grouped.items():
        table = cuts[field] = {}
        for group, subset in buckets.items():
            table[group] = {
                "total": len(subset),
                "arms": {
                    arm: {
                        "within30": sum(correct(rows[g, arm], 30) for g in subset),
                        "final": sum(correct(rows[g, arm]) for g in subset),
                    }
                    for arm in arms
                },
            }
        if field == "family" and buckets:
            for arm in arms:
                summary[arm]["macro30"] = mean(
                    x["arms"][arm]["within30"] / x["total"] for x in table.values()
                )
    pairs = {a: matched(left, a, ids, rows, grouped["family"]) for a in arms[1:]}
    decision = None
    if arms == ARMS:
        adjusted = holm({a: pairs[a]["within30"]["exactP"] for a in EXTERNAL})
        for a, p in adjusted.items():
            pair = pairs[a]
            pair["holmP"] = p
            pair["supported"] = (
                pair["practical"] and p < 0.05 and pair["macroGap30"] > 0
            )
        decision = {
            "practicalAll": all(pairs[a]["practical"] for a in EXTERNAL),
            "supportedAll": all(pairs[a]["supported"] for a in EXTERNAL),
        }
    return {
        "matchedGoals": len(ids),
        "reference": left,
        "arms": summary,
        "pairs": pairs,
        "groups": cuts,
        "decision": decision,
    }


def validate_trial(row, mode):
    assert hashlib.sha256(row["raw"].encode()).hexdigest() == row["sha256"]
    score = row["score"]
    assert all(
        type(score[k]) is bool
        for k in (
            "passed",
            "numeric",
            "initial",
            "stable",
            "semantic",
            "ordered",
            "byLabel",
        )
    )
    assert score["passed"] == (score["reason"] == "pass")
    assert score["passed"] == (
        not row["row"].get("error")
        and all(score[k] for k in ("semantic", "numeric", "initial", "stable"))
    )
    if score["passed"]:
        assert score["byLabel"] and row["actionMs"] is not None
    t = row["checkedMs"]
    assert isfinite(t) and t >= 0
    if row["actionMs"] is not None:
        assert 0 < row["actionMs"] <= t
    if mode == "qwen":
        assert 0 < row["doneMs"] <= t and isfinite(row["doneMs"])
        if row["actionMs"] is not None:
            assert row["actionMs"] >= row["doneMs"]
        if row["firstMs"] is not None:
            assert 0 <= row["firstMs"] <= row["doneMs"]
        if row["finish"] != "stop":
            assert not score["passed"]
        assert row["retokenized"] >= 0


def summarize(path, limit=None):
    history = list(records(path))
    mode = history[0]["mode"]
    assert mode in ("small", "qwen")
    arms = SMALL if mode == "small" else ARMS
    goals = cases()
    fingerprint = verify()
    schedule = assignments(goals, arms)
    headers = [h for h in history if h["event"] == "header"]
    assert headers and history[0]["event"] == "header"
    started = []
    rows = {}
    for h in history:
        kind = h["event"]
        if kind == "header":
            assert (
                h["lock"] == fingerprint
                and h["mode"] == mode
                and h["resume"] == len(started)
            )
            if mode == "qwen":
                assert (
                    h["model"]["weights"] == WEIGHT_SHA
                    and h["model"]["version"] == VERSION
                )
        elif kind == "begin":
            assert key(h) == schedule[len(started)]
            started.append(key(h))
        elif kind == "trial":
            k = key(h)
            assert k == started[-1] and k not in rows
            validate_trial(h, mode)
            rows[k] = h
        else:
            assert (
                kind == "end"
                and h == history[-1]
                and h["started"] == len(started)
                and h["planned"] == len(schedule)
            )
    closed = history[-1]["event"] == "end"
    if limit is None and not closed:
        raise ValueError("Incomplete log. Use --limit for a provisional analysis.")
    missing = [k for k in started if k not in rows]
    for k in missing:
        # If a process died after durable begin, it counts as failure. Do not
        # replace an interrupted generation with a fresh attempt.
        rows[k] = {
            "row": {"error": "interruption"},
            "score": {
                "passed": False,
                "byLabel": False,
                "numeric": False,
                "reason": "interruption",
            },
        }
    n = len(started) // len(arms)
    if limit is not None:
        assert 0 < limit <= n and not set(missing).intersection(
            started[: limit * len(arms)]
        )
        n = limit
    return {
        "lock": fingerprint,
        "source": sha(path),
        "mode": mode,
        "closed": closed,
        "started": len(started),
        "unstarted": len(schedule) - len(started),
        "missing": missing,
        "outsideMatched": started[n * len(arms) :],
        **analyze(goals[:n], arms, rows),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--limit", type=int)
    args = parser.parse_args()
    print(
        json.dumps(
            summarize(args.path, args.limit),
            ensure_ascii=False,
            indent=2,
            allow_nan=False,
        )
    )
