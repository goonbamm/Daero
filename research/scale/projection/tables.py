"""Audit fresh Chromium inputs independently of JS inference, replay and grading."""

import argparse
import json
from collections import Counter
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import results
from results import s

LABEL = {
    "합계": "sum",
    "평균": "mean",
    "최댓값": "max",
    "최솟값": "min",
    "최대": "max",
    "최소": "min",
    "건수": "count",
}


def displayed_mean(values):
    # The public renderer formats numbers with Intl.NumberFormat and at
    # most eight decimal digits. Compare directly at that precision, while
    # keeping the VM's full-precision checks in judge.mjs unchanged.
    value = Decimal(sum(values)) / len(values)
    return float(value.quantize(Decimal("0.00000001"), rounding=ROUND_HALF_UP))


AGGREGATE = {"sum": sum, "count": len, "max": max, "min": min, "mean": displayed_mean}
BROWSER = results.FOLDER / "browser.json"
REPORT = s.HERE / "TABLES.md"


def read_intents(goals):
    read = s.read(s.HERE / "reader.json")
    assert len(read) == len(goals)
    assert {x[0] for x in read} == goals.keys()
    for tag, unit, metrics, scope, op, threshold in read:
        g = goals[tag]
        assert [unit, sorted(metrics), scope, op, threshold] == [
            g["unit"],
            sorted(g["metrics"]),
            g["scope"],
            g["condition"],
            g["threshold"],
        ], tag


def truth(goal, xs, cutoff):
    """Only the goal and the new inputs are used, including empty aggregates."""
    group = goal["scope"] == "group"
    values = {} if group else {"": []}
    for i, x in enumerate(xs):
        if goal["condition"] == "ge" and x < cutoff:
            continue
        if goal["condition"] == "gt" and x <= cutoff:
            continue
        key = ("가", "나")[i % 2] if group else ""
        values.setdefault(key, []).append(x)
    return {
        k: {m: AGGREGATE[m](v) if v else 0 for m in goal["metrics"]}
        for k, v in values.items()
    }


def observed(goal, snap):
    def record(pairs):
        row = {LABEL[k]: x for k, x in pairs}
        assert len(row) == len(pairs) and all(
            type(x) in (int, float) for x in row.values()
        )
        return row

    if goal["scope"] == "all":
        return {"": record(snap)}
    fields = snap["header"]
    assert fields[0] == "이름"
    assert sorted(LABEL[x] for x in fields[1:]) == sorted(goal["metrics"])
    rows = {k: record(list(zip(fields[1:], v, strict=True))) for k, *v in snap["body"]}
    assert len(rows) == len(snap["body"])
    return rows


def check_one(g, row):
    t = g["threshold"]
    if t is None:
        xs = [3, 2, 15, 6, 1, 4, 18, 23]
    else:
        xs = [t + delta for delta in (0, -2, 6, 2, -1, 4, 0, 6)]
    assert xs == row["values"]
    assert row["cutoff"] == (None if t is None else t + 3)
    trials = [(2, t), (4, t), (8, t)]
    if t is not None:
        trials.append((8, t + 3))
    numbers = 0
    for snap, (n, cutoff) in zip(row["snapshots"], trials, strict=True):
        expected = truth(g, xs[:n], cutoff)
        got = observed(g, snap)
        assert got == expected, (
            row["model"],
            g["id"],
            row["arm"],
            n,
            cutoff,
            got,
            expected,
        )
        numbers += sum(len(r) for r in expected.values())
    return len(trials), numbers


def predictions():
    answers = {}
    for name in s.MODELS:
        raw = (results.FOLDER / f"{name}.jsonl").read_bytes().splitlines()
        for line in raw[1:-1]:
            row = json.loads(line)
            answers[name, row["arm"], row["id"]] = row
    assert len(answers) == 384
    return answers


def audit(browser_path, goals, answers, lock):
    events = s.read(browser_path)
    assert events["lock"] == lock
    keys = {k for k, row in answers.items() if row["score"]["verdict"] == "pass"}
    per_arm = {(m, a): Counter() for m in s.MODELS for a in s.ARMS}
    extras = []
    for row in events["observations"]:
        m, a, k = row["model"], row["arm"], row["id"]
        keys.remove((m, a, k))
        g = goals[k]
        trials, count = check_one(g, row)
        src = answers[m, a, k]["prediction"]["source"].splitlines()
        for kind, field in [
            ("show", "outputs"),
            ("button", "buttons"),
            ("table", "tables"),
        ]:
            # The two equivalent legacy min/max labels are accepted above.
            names = [
                x.split(" = ")[0][len(kind) + 1 :].split(" if ")[0]
                for x in src
                if x.startswith(kind + " ")
            ]
            assert names == row[field], (m, a, k, kind, names, row[field])
        edit = "수정" in row["buttons"]
        leader = "공동 선두 포함" in row["tables"]
        assert any("누르면 삭제" in x for x in src)
        if edit or leader:
            extras.append((m, a, k, "edit" if edit else "leaders"))
        per_arm[m, a].update(
            apps=1,
            adds=8,
            snapshots=trials,
            numbers=count,
            changed=int(g["condition"] is not None),
            edit=int(edit),
            leaders=int(leader),
        )
    assert not keys, keys
    return events["browser"], per_arm, extras


def table(headers, rows):
    def row(values):
        return "| " + " | ".join(map(str, values)) + " |"

    return "\n".join([row(headers), row(["---"] * len(headers)), *map(row, rows)])


def report():
    goals = {g["id"]: g for g in s.load()}
    read_intents(goals)
    stats = results.build(results.FOLDER)
    assert stats == s.read(results.FOLDER / "summary.json")
    answers = predictions()
    version, per_arm, extras = audit(BROWSER, goals, answers, stats["lock"])
    models = stats["models"]
    groups = ("single", "double", "held", "ge", "gt", "all", "group", "G", "H")
    accuracy, errors, move, observations = [], [], [], []
    fields = ["apps", "adds", "snapshots", "numbers", "changed", "edit", "leaders"]
    total = sum(per_arm.values(), Counter())
    reasons = [
        k
        for k in results.REASONS
        if any(
            k in arm["wrongByReason"]
            for r in models.values()
            for arm in r["summary"].values()
        )
    ]
    for m, r in models.items():
        for a in s.ARMS:
            va = r["summary"][a]
            accuracy.append(
                [
                    m,
                    a,
                    va["verdicts"]["pass"],
                    *[r["groups"][k][a]["verdicts"]["pass"] for k in groups],
                ]
            )
            errors.append(
                [
                    m,
                    a,
                    va["verdicts"]["declined"],
                    va["verdicts"]["wrong"],
                    *[va["wrongByReason"].get(x, 0) for x in reasons],
                ]
            )
            observations.append([m, a, *[per_arm[m, a][k] for k in fields]])
        changes = r["paired"]["transition"]
        for old in results.VERDICTS:
            move.append([m, old, *[len(changes[old][k]) for k in results.VERDICTS]])
    observations.append(["Total", "", *[total[x] for x in fields]])
    assert total["apps"] == sum(row[2] for row in accuracy)
    parts = [
        "# Full results · Flow recording experiment",
        "Generated by [tables.py](tables.py). Each row of accuracy counts unique requests within a model and selector. The same 64 requests appear six times. Only the public weights are the primary comparison.",
        "## Passing requests",
        table(
            [
                "Weights",
                "Selector",
                "All 64",
                "Single 32",
                "Dual 16",
                "Held 16",
                "≥ max 8",
                "> count 8",
                "Global 32",
                "Grouped 32",
                "G 32",
                "H 32",
            ],
            accuracy,
        ),
        "Single and dual are unfiltered. Held requests combine a comparison with an aggregate. Scope and author columns overlap those categories.",
        "## Failures",
        table(["Weights", "Selector", "Declined", "Wrong", *reasons], errors),
        "Each emitted failure is counted by its first failed check in [judge.mjs](judge.mjs). A missing metric can mask a second mistake. A refusal emits no program.",
        "## Paired changes",
        table(
            [
                "Weights",
                "Original verdict",
                "Projected pass",
                "Projected wrong",
                "Projected decline",
            ],
            move,
        ),
        "Every extra pass also came with extra mistakes among previously declined goals. The [raw summary](results/summary.json) lists the IDs for each transition, order splits, exact paired p-values and the predefined decision.",
        "## Post hoc inspection of the rendered apps",
        f"Chromium {version}, offline. These are model × selector × goal runs, including duplicates. Each saved pass received eight additions in the real DOM with different values from the primary check. We read the displayed metrics after additions 2, 4 and 8. Filtered cases got another check after raising the cutoff by three. Independent Python arithmetic matched all {total['snapshots']} snapshots, including empty grouped tables. No displayed metric was missing or duplicated.",
        table(
            [
                "Weights",
                "Selector",
                "Apps",
                "Adds",
                "Snapshots",
                "Numbers",
                "Cutoff changes",
                "Edit",
                "Leaders",
            ],
            observations,
        ),
        "Edit and Leaders count optional controls or extra result tables in the accepted apps. All have a row deletion list. The primary checks score the requested behavior, not the absence of unrelated controls. This inspection does not certify other actions, arbitrary inputs or the quality of every label.",
        table(["Weights", "Selector", "ID", "Extra feature"], extras),
        "An independent AI reader interpreted the 64 texts without answer keys or predictions. [Their annotations](reader.json) match every unit, unordered metric set, scope, comparison and threshold. This checks consistency, not real-user agreement.",
        "The browser [observations](results/browser.json) are linked to the frozen study by the lock digest. Run [the offline replay](REPRODUCE.md) to regenerate them.",
        "## Per request",
        "Each column shows original → projected. A dash means no program. An error names the first failed check. The [lab](../../../demo/Daero-flow-lab.zip) contains all programs and interactive previews for the passes.",
    ]

    def verdict(m, a, k):
        score = answers[m, a, k]["score"]
        return {"pass": "pass", "wrong": score["reason"], "declined": "–"}[
            score["verdict"]
        ]

    parts.append(
        table(
            ["ID", "Subset", *s.MODELS],
            [
                [
                    k,
                    s.kind(g),
                    *[" → ".join(verdict(m, a, k) for a in s.ARMS) for m in s.MODELS],
                ]
                for k, g in goals.items()
            ],
        )
    )
    return "\n\n".join(parts) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    opt = parser.add_mutually_exclusive_group()
    opt.add_argument("--check", action="store_true")
    opt.add_argument(
        "--browser",
        type=Path,
        help="Compare a fresh offline DOM run to the saved observations",
    )
    args = parser.parse_args()
    text = report()
    if args.check:
        assert text == REPORT.read_text()
        print(
            "All 64 annotations, 384 verdicts, rendered readings and tables verified."
        )
    elif args.browser:
        one, two = [s.read(x) for x in (BROWSER, args.browser)]
        assert one["lock"] == two["lock"]
        assert one["observations"] == two["observations"]
        print("Identical DOM observations in", one["browser"], "and", two["browser"])
    else:
        print(text, end="")
