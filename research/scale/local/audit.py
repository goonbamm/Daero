"""Validate the two four-way trials independently, including browser readings."""

import argparse
import hashlib
import math
import sys
from collections import Counter
from pathlib import Path
from statistics import median
from zipfile import ZipFile

import report
from report import s

sys.path.insert(0, str(s.prior.BASE))
import analyze
from tables import check_one, table

OBS = s.HERE / "results/observations.json"
DEMO = s.HERE / "results/interaction.json"
TRIALS = {"factors": analyze, "local": report}
HEADINGS = {
    "published": "Public Flow",
    "projected": "Joint selection",
    "corpus": "Sentence",
    "plus": "Sentence + phrases",
    "pooled": "Local pooling",
    "aligned": "Marked cues",
}
PRIMARY = {"factors": "plus", "local": "aligned"}


def consistent(path, goals):
    annotations = s.read(path)
    assert len(annotations) == len(goals)
    assert {x[0] for x in annotations} == goals.keys()
    for tag, *intent in annotations:
        g = goals[tag]
        if g.get("external"):
            assert intent == ["external"]
        else:
            unit, metrics, scope, test, threshold = intent
            assert [unit, sorted(metrics), scope, test, threshold] == [
                g["unit"],
                sorted(g["metrics"]),
                g["scope"],
                g["condition"],
                g["threshold"],
            ], tag


def ordered(nodes):
    # Our lowering has no consumers of either aggregate and no extra
    # controls. Sorting 10/12 here is valid only for those exact models.
    assert len(nodes) == 16 and not any({10, 12}.intersection(n["args"]) for n in nodes)
    copy = nodes.copy()
    copy[10], copy[12] = sorted((copy[10], copy[12]), key=lambda x: x["op"])
    return copy


def check_browser(observations, goals, data):
    passed = {
        (a, tag)
        for a, results in data.items()
        for tag, out in results.items()
        if out["score"]["verdict"] == "pass"
    }
    oracle = {
        r["id"]: r["nodes"]
        for r in s.prior.previous.oracle(
            [g for g in goals.values() if not g.get("external")]
        )
    }
    counts = {arm: Counter() for arm in data}
    for obs in observations:
        arm = obs["model"]
        tag = obs["id"]
        assert obs["arm"] == "stage"
        passed.remove((arm, tag))
        g = goals[tag]
        snapshots, numbers = check_one(g, obs)
        pred = data[arm][tag]["prediction"]
        for prefix, label in [
            ("show", "outputs"),
            ("button", "buttons"),
            ("table", "tables"),
        ]:
            expected = [
                x.split(" = ")[0][len(prefix) + 1 :].split(" if ")[0]
                for x in pred["source"].splitlines()
                if x.startswith(prefix + " ")
            ]
            assert obs[label] == expected
        if arm not in {"published", "projected"}:
            assert ordered(pred["nodes"]) == ordered(oracle[tag]), (arm, tag)
        counts[arm].update(
            apps=1,
            adds=8,
            snapshots=snapshots,
            numbers=numbers,
            changes=int(obs["cutoff"] is not None),
            edits=int("수정" in obs["buttons"]),
        )
    assert not passed, passed
    return counts


def methods(stats):
    rows = []
    for k, r in stats["models"].items():
        d = r["summary"]
        rows.append(
            [
                HEADINGS[k],
                d["pass"],
                d["wrong"],
                d["declined"],
                r["unsupported"]["declined"],
                f"{d['timing']['p50ms']:.3f}",
                f"{d['timing']['p95ms']:.3f}",
            ]
        )
    return table(
        [
            "Method",
            "Pass /64",
            "Wrong /64",
            "Decline /64",
            "Decline /16 external",
            "p50 ms",
            "p95 ms",
        ],
        rows,
    )


def paired_latency(data, pairs, chosen):
    rows = []
    changes = []
    for tag in pairs["pass"]["pass"]:
        a, b = (data[m][tag]["ns"] / 1_000_000 for m in ("published", chosen))
        changes.append(b - a)
        rows.append([tag, f"{a:.4f}", f"{b:.4f}", f"{b - a:+.4f}"])
    assert changes
    winners = sum(x < 0 for x in changes)
    return (
        f"Both primary methods passed {len(changes)} of 64 goals in common. The last method was faster on {winners} of these. "
        f"The median paired difference was {median(changes):+.4f} ms. These are post hoc, success-conditioned comparisons without browser times.\n\n"
        + table(
            ["Shared pass", "Public Flow ms", HEADINGS[chosen] + " ms", "Δ ms"], rows
        )
    )


def trial(key, stored):
    module = TRIALS[key]
    path = module.TRIALS.parent.parent
    stats = module.report()
    assert s.read(module.SUMMARY) == stats and stored["locks"][key] == stats["lock"]
    goals, data, _ = module.attempts(module.TRIALS)
    consistent(path / "reader.json", goals)
    observations = [r for r in stored["observations"] if r["study"] == key]
    counts = check_browser(observations, goals, data)
    names = [HEADINGS[m] for m in data]
    chosen = PRIMARY[key]
    models = stats["models"]
    groups = list(models["published"]["groups"])
    breakdown = []
    for kind in groups:
        rows = [r["groups"][kind] for r in models.values()]
        breakdown.append(
            [
                kind,
                rows[0]["n"],
                *[r["pass"] for r in rows],
                rows[-1]["pass"] - rows[0]["pass"],
            ]
        )
    contrasts = []
    for label, info in stats["contrasts"].items():
        contrasts.append(
            [
                label,
                HEADINGS[info["from"]],
                HEADINGS[info["to"]],
                info["gained"],
                info["lost"],
                info["net"],
                f"{info['exactP']:.7g}",
            ]
        )
    reasons = sorted({r for x in models.values() for r in x["summary"]["byReason"]})
    failures = [
        [HEADINGS[k], *[r["summary"]["byReason"].get(reason, 0) for reason in reasons]]
        for k, r in models.items()
    ]
    fields = ("apps", "adds", "snapshots", "numbers", "changes", "edits")
    total = sum(counts.values(), Counter())
    browser = [
        [HEADINGS[arm], *[count[k] for k in fields]] for arm, count in counts.items()
    ]
    browser.append(["Total", *[total[k] for k in fields]])
    cache = []
    for tag, g in goals.items():

        def mark(out, g=g):
            verdict = out["verdict"]
            if g.get("external"):
                return "blocked" if verdict == "declined" else "emitted"
            return {"pass": "pass", "wrong": out["reason"], "declined": "–"}[verdict]

        cache.append(
            [tag, s.kind(g), *[mark(rows[tag]["score"]) for rows in data.values()]]
        )
    unit_deltas = [row[-1] for row in breakdown if row[1] == 8]
    assert len(unit_deltas) == 8
    gain = stats["contrasts"]["primary"]["net"]
    omit = [gain - value for value in unit_deltas]
    final = models[chosen]
    paired = stats["contrasts"]["primary"]["transitions"]
    decision = "met" if stats["eligibility"]["met"] else "missed"
    parts = [
        "# Recording trials · "
        + ("character positions" if key == "local" else "sentence scores"),
        "Generated by [the audit](../local/audit.py). [Design](PROTOCOL.ko.md) · [Goals](goals.json) · [All predictions](results/first.jsonl) · [Paired IDs](results/summary.json) · [Reader annotations](reader.json)",
        "## First attempts",
        methods(stats),
        "Each method received each goal once. Pass, wrong and decline partition the 64 positive goals. The next column counts appropriate declines among the 16 separate requests that require an external service. Times cover all 64 positive decisions on a warm Node process, including declines and compilation. Browser display and actions are measured separately.",
        "## Paired differences",
        table(
            ["Contrast", "From", "To", "Gained", "Lost", "Net", "Exact p"], contrasts
        ),
        f"The primary comparison {decision} the preset criteria. The two-sided McNemar p-values are descriptive. Each author and each unit contributes related cases. Omitting each measurement unit in turn leaves a primary difference from {min(omit):+d} to {max(omit):+d} passes out of 56.",
        table(
            ["Released Flow → " + HEADINGS[chosen], "Pass", "Wrong", "Decline"],
            [
                [old, *[len(values[k]) for k in ("pass", "wrong", "declined")]]
                for old, values in paired.items()
            ],
        ),
        "## Latency on shared successes",
        paired_latency(data, paired, chosen),
        "## Passes by subset",
        table(["Subset", "N", *names, "Last − first"], breakdown),
        "Single and double without the held prefix are unfiltered. Each held case contains ≥ with maximum or > with count. The all/group, author, unit and condition splits overlap. Only the twoMetrics contrast, when shown, uses the 32 double-aggregate cases.",
        "## First failed check",
        table(["Method", *reasons], failures),
        "Earlier failed checks can mask later mistakes. External emissions by the last model were "
        + ", ".join(final["unsupported"]["emitted"])
        + ".",
        "## Post hoc rendering and graph checks",
        table(
            [
                "Method",
                "Passes",
                "Adds",
                "Snapshots",
                "Numbers",
                "Filter edits",
                "Extra edit controls",
            ],
            browser,
        ),
        f"Chromium {stored['browser']} executed all saved passes offline on different values. We checked the display after 2, 4 and 8 additions, and after a threshold change where applicable. Python independently verified each displayed metric. Multiple methods may produce the same app. Counts describe executions.",
        "Every passing sparse classifier graph matched the 16 reference slots including the measurement, comparison, literal and edges, after sorting independent aggregate slots 10 and 12. The comparison allows these two outputs to change places. The lowering grammar is supplied to the models.",
        "The display comparison uses the public renderer’s eight-decimal maximum, including recurring decimal means. The original VM checks keep their full numeric precision.",
        "## Per request",
        "A dash is a decline on a supported goal. Blocked is a decline on an external request. Emitted is an unsupported app. Other failures show the first failed check.",
        table(["ID", "Subset", *names], cache),
    ]
    return path / "TABLES.md", "\n\n".join(parts) + "\n", total


def metric(xs):
    return f"{median(xs):.2f}", f"{sorted(xs)[math.ceil(len(xs) * 0.95) - 1]:.2f}"


def interaction(results):
    for row in results:
        assert type(row["inView"]) is bool
        assert 0 < row["readyMs"] <= row["firstResultMs"]
        index = row["index"]
        expected = [20, 66, 7, 11][index]
        header = [
            ["이름", "최댓값", "평균"],
            ["이름", "평균", "최댓값"],
            ["최댓값", "평균"],
            ["이름", "최솟값", "최댓값"],
        ][index]
        assert sorted(row["labels"]) == sorted(header)
        assert row["shown"] == [
            ["가" if k == "이름" else str(expected) for k in header]
        ]
    return [
        len(results),
        sum(x["inView"] for x in results),
        *metric([x["readyMs"] for x in results]),
        *metric([x["firstResultMs"] for x in results]),
    ]


def display(totals):
    log = s.read(DEMO)
    name = "Daero-records-lab"
    with ZipFile(s.prior.ROOT / "demo" / (name + ".zip")) as z:
        assert log["html"] == hashlib.sha256(z.read(name + ".html")).hexdigest()
    assert log["script"] == s.digest(s.HERE / "view/interaction.mjs")
    trials = log["trials"]
    assert len(trials) == 80
    assert [(r["width"], r["height"], r["round"], r["index"]) for r in trials] == [
        (w, h, r, (j + r) % 4)
        for w, h in [(1280, 900), (390, 844)]
        for r in range(10)
        for j in range(4)
    ]
    info = [["Both", "All", *interaction(trials)]]
    examples = s.read(s.HERE / "view/examples.json")
    for w in [1280, 390]:
        subset = [r for r in trials if r["width"] == w]
        info.append([w, "All", *interaction(subset)])
        for index, example in enumerate(examples):
            info.append(
                [
                    w,
                    example["name"][1],
                    *interaction([r for r in subset if r["index"] == index]),
                ]
            )
    return s.HERE / "INTERACTION.md", "\n\n".join(
        [
            "# From committed text to a working record app",
            "[Measurement plan](view/INTERACTION.ko.md) · [Examples](view/examples.json) · [Measurement code](view/interaction.mjs) · [All timings](results/interaction.json) · [Offline ZIP](../../../demo/Daero-records-lab.zip?raw=true)",
            "These are four selected, working **development demos**. Ten runs each at two viewport sizes followed a warm-up. They are separate from the 80 new evaluation prompts. All 80 first actions produced the expected values. This does not estimate accuracy or timing on unseen user goals.",
            table(
                [
                    "Width",
                    "Example",
                    "Runs",
                    "Button in view",
                    "Ready p50",
                    "Ready p95",
                    "Result p50",
                    "Result p95",
                ],
                info,
            ),
            "All times are in milliseconds from setting the final request text. Ready includes two animation-frame callbacks and a DOM layout check. Result adds a scripted scroll if needed, a name when required, one numeric entry, an add action, two more frame callbacks and reading the result. The button was below the initial viewport in every 390 × 844 run. Users need to scroll or use the jump link.",
            f"Offline headless Chromium {log['chromium']} on {log['cpu']}, with one CPU training thread active. Frame callbacks approximate rendering opportunities. No hardware display timing, human interaction delay, actual phone, speech recognition, cold start or network is measured.",
            "## Separate archive audit",
            f"On the two fresh trials we replayed all {totals['apps']} successful model × goal outputs from stored programs, including repeated goals. The [browser probe](../projection/view/inspect.mjs) added {totals['adds']} other records and changed {totals['changes']} cutoffs. Independent Python calculations matched {totals['numbers']} displayed numbers in {totals['snapshots']} snapshots, including empty tables. These actions did not time or recall a predictor.",
            "[Earlier trial](../factors/TABLES.md) · [Final trial](TABLES.md) · [Browser output](results/observations.json) · [Reproduce](REPRODUCE.md)",
        ]
    ) + "\n"


def write(path, doc, check):
    if check:
        assert doc == path.read_text(), path
    else:
        path.write_text(doc)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--browser", type=Path)
    args = parser.parse_args()
    stored = s.read(OBS)
    if args.browser:
        trial_data = s.read(args.browser)
        for name in ("locks", "observations"):
            assert trial_data[name] == stored[name]
    assert len(stored["observations"]) == 120
    assert set(stored["locks"]) == set(TRIALS)
    total = Counter()
    for k in TRIALS:
        path, doc, counts = trial(k, stored)
        write(path, doc, not args.write)
        total += counts
    assert total["apps"] == 120
    write(*display(total), not args.write)
    print(
        "Validated 160 reader annotations, 640 decisions, 80 development timings and",
        dict(total),
    )
