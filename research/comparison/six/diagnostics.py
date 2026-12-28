"""Exploratory timing and robustness, distinct from locked tests in stats.py."""

import argparse
import json
from collections import Counter
from pathlib import Path
from statistics import median

from review import eligible
from run import key, records
from stats import EXTERNAL, correct, distribution, summarize
from suite import ARMS, cases


def clusters(gaps):
    """Descriptive exact two-sided test under exchange within whole formulas.

    Each sign is shared by every task using the same formula. The statistic is
    the prompt-weighted difference in counts, as in the primary decision. The
    exchangeability assumption remains unverified. This is a sensitivity check.
    """
    totals = Counter({0: 1})
    for gap in gaps:
        nxt = Counter()
        for n, count in totals.items():
            nxt[n + gap] += count
            nxt[n - gap] += count
        totals = nxt
    observed = abs(sum(gaps))
    return sum(n for d, n in totals.items() if abs(d) >= observed) / totals.total()


def diagnostic(selected):
    def by_time(row, seconds):
        return correct(row, seconds)

    def including_setup(row):
        return correct(row) and row["actionMs"] + row["installMs"] <= 30000

    def differences(a, b, trial):
        return distribution(r[a] - r[b] for r in selected if trial(r))

    bands = (20, 25, 28, 30, 32, 35, 40, 45, 50, 60, 90)
    timely = [r for r in selected if correct(r)]
    return {
        "n": len(selected),
        "within": {str(t): sum(by_time(r, t) for r in selected) for t in bands},
        "by30WithPrefixRestore": sum(including_setup(r) for r in selected),
        "withinOneSecondOf30": [
            r["id"] for r in timely if abs(r["actionMs"] - 30000) <= 1000
        ],
        "validTermination": sum(r["finish"] == "stop" for r in selected),
        "behaviorAll": sum(eligible(r) for r in selected),
        "behaviorAllWithin30": sum(
            eligible(r) and r["actionMs"] <= 30000 for r in selected
        ),
        "labelsAloneFail": [
            r["id"] for r in selected if eligible(r) and not correct(r)
        ],
        "tokensTotal": sum(r["retokenized"] for r in selected),
        "restoreMs": distribution(r["installMs"] for r in selected),
        "firstToDoneMs": differences(
            "doneMs", "firstMs", lambda r: r.get("firstMs") is not None
        ),
        "doneToActionOnPassMs": differences("actionMs", "doneMs", correct),
        "durationAllAttemptsSeconds": sum(r["checkedMs"] for r in selected) / 1000,
    }


def pair(left, right, goals, rows, comparison):
    passed = comparison["final"]["both"]
    earlier = [
        g for g in passed if rows[g, left]["actionMs"] < rows[g, right]["actionMs"]
    ]
    differences = [
        rows[g, left]["actionMs"] - rows[g, right]["actionMs"] for g in passed
    ]
    gaps = [v["gap"] for v in comparison["byFamily30"].values()]
    assert sum(gaps) == comparison["within30"]["gap"]
    effects = {}
    for sign in ("first", "later"):

        def precedes(g):
            return rows[g, left]["utc"] < rows[g, right]["utc"]

        ids = [g["id"] for g in goals if precedes(g["id"]) == (sign == "first")]
        both = [g for g in ids if g in passed]
        effects[sign] = {
            "n": len(ids),
            "gap": sum(
                int(correct(rows[g, left], 30)) - int(correct(rows[g, right], 30))
                for g in ids
            ),
            "deltaOnBothMs": distribution(
                rows[g, left]["actionMs"] - rows[g, right]["actionMs"] for g in both
            ),
        }
    assert sum(x["n"] for x in effects.values()) == 48
    return {
        "commonPassCount": len(passed),
        "earlierOnCommon": len(earlier),
        "deltaOnBothMs": median(differences) if differences else None,
        "orderSensitivity": effects,
        "familiesWithNonzeroDifference": sum(g != 0 for g in gaps),
        "flipWholeFormulaP": clusters(gaps),
    }


def analyze(path):
    stats = summarize(path)
    assert (
        stats["mode"] == "qwen" and stats["matchedGoals"] == 48 and not stats["missing"]
    )
    goals = cases()
    rows = {key(r): r for r in records(path) if r["event"] == "trial"}
    arms = {a: diagnostic([rows[g["id"], a] for g in goals]) for a in ARMS}
    for a, d in arms.items():
        assert d["within"]["30"] == stats["arms"][a]["within"]["30"]
    return {
        "source": stats["source"],
        "arms": arms,
        "pairs": {
            a: pair(ARMS[0], a, goals, rows, stats["pairs"][a]) for a in EXTERNAL
        },
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("log", type=Path)
    args = p.parse_args()
    print(json.dumps(analyze(args.log), indent=2, allow_nan=False))
