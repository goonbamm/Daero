"""Compare evaluate.py JSON reports on the same public development prompts."""

import argparse
import json
from itertools import combinations
from math import comb
from pathlib import Path

FLOW = Path(__file__).resolve().parents[1] / "flow"
READING = json.loads((FLOW / "reading.json").read_bytes())
CONTRAST = json.loads((FLOW / "contrast.json").read_bytes())
DENOMINATORS = {"semantic": 32, "replay": 32, "contrast": 8, "paired": 4}


def checked(report):
    if (
        report["split"] != "public development"
        or report["denominators"] != DENOMINATORS
    ):
        raise ValueError("Expected public development split and original denominators")
    rows, pairs = report["rows"], report["pairs"]
    if len(rows) != 32 or len(pairs) != 8:
        raise ValueError("Expected 32 reading and 8 contrast rows")
    for row, goal in zip(rows, READING, strict=True):
        if row["text"] != goal["text"] or row["expected"] != [
            goal[k] for k in ("unit", "op", "scope")
        ]:
            raise ValueError("Reading prompt or expected graph label mismatch")
        if row["replay"] and not row["semantic"]:
            raise ValueError("Replay success without semantic match")
    if "contrast_texts" not in report:
        # Archived Flow reports identified variants by pair and name only.
        ref = json.loads((FLOW / "tuned.json").read_bytes())["tuned"]
        if (
            report["model"].get("published_sha256") != ref["hash"]
            or pairs != ref["pairs"]
            or rows != ref["rows"]
        ):
            raise ValueError("Missing contrast texts outside verified Flow baseline")
    elif report["contrast_texts"] != [c["text"] for c in CONTRAST]:
        raise ValueError("Contrast prompts differ")
    for row, goal in zip(pairs, CONTRAST, strict=True):
        if any(row[k] != goal[k] for k in ("pair", "variant")):
            raise ValueError("Contrast pair or variant mismatch")
    scores = {
        "semantic": [r["semantic"] for r in rows],
        "replay": [r["replay"] for r in rows],
        "contrast": [r["pass"] for r in pairs],
        "paired": [
            a["pass"] and b["pass"]
            for a, b in zip(pairs[::2], pairs[1::2], strict=True)
        ],
    }
    if any(type(v) is not bool for vals in scores.values() for v in vals):
        raise ValueError("Verdicts must be booleans")
    if {k: sum(vals) for k, vals in scores.items()} != report["summary"]:
        raise ValueError("Summary disagrees with individual verdicts")
    return scores


def changes(before, after, ids):
    fixed, broken = [], []
    for a, b, label in zip(before, after, ids, strict=True):
        if a != b:
            (fixed if b else broken).append(label)
    w, l = len(fixed), len(broken)
    n = w + l
    # Two-sided conditional McNemar. Identical predictions have p = 1.
    p = min(1, 2 * sum(comb(n, i) for i in range(min(w, l) + 1)) / (2**n))
    return {
        "total": len(ids),
        "before": sum(before),
        "after": sum(after),
        "wins": w,
        "losses": l,
        "both_pass": sum(before) - l,
        "both_fail": len(ids) - sum(before) - w,
        "fixed": fixed,
        "broken": broken,
        "mcnemar_exact_p": p,
    }


def compare(reports):
    ids = {
        "replay": [f"reading-{i:02d}" for i in range(1, 33)],
        "contrast": [f"contrast-{i:02d}" for i in range(1, 9)],
        "paired": [r["pair"] for r in CONTRAST[::2]],
    }
    scores = {name: checked(report) for name, report in reports.items()}
    comparisons = []
    for a, b in combinations(scores, 2):
        row = {k: changes(scores[a][k], scores[b][k], keys) for k, keys in ids.items()}
        # Variants of one contrast belong together. Treat pairs as units.
        row["contrast"].pop("mcnemar_exact_p")
        comparisons.append({"from": a, "to": b, **row})
    return {
        "split": "public development",
        "denominators": DENOMINATORS,
        "interpretation": "Wins and fixes favor 'to'. Paired requires both contrast variants to pass. Two-sided exact p values are exploratory and unadjusted for multiple comparisons.",
        "prompts": {
            label: goal["text"]
            for label, goal in zip(
                ids["replay"] + ids["contrast"], READING + CONTRAST, strict=True
            )
        },
        "models": {
            k: {
                "model": v["model"],
                "weights": v["weights"],
                "summary": v["summary"],
                "logits_sha256": v["logits_sha256"],
                "contrast_alignment": "text"
                if "contrast_texts" in v
                else "archived Flow variants",
            }
            for k, v in reports.items()
        },
        "comparisons": comparisons,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--baseline", type=Path, required=True)
    p.add_argument("--run", type=Path, nargs="+", action="extend", required=True)
    args = p.parse_args()
    files = {
        "baseline": args.baseline,
        **{f"run{i}": path for i, path in enumerate(args.run, 1)},
    }
    try:
        result = compare(
            {k: json.loads(path.read_bytes()) for k, path in files.items()}
        )
    except (ValueError, KeyError, TypeError) as exc:
        p.error(f"{exc}. Regenerate all reports using the current evaluate.py.")
    print(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
