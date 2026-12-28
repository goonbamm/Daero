"""Offline sign-change diagnostic on all five goals explicitly mentioning 음수."""

import argparse
import ast
import json
import subprocess
from pathlib import Path

from audit import passes
from oracle import render
from run import key, records
from stats import summarize
from suite import ARMS, HERE, calculate, cases, loads, sha

VECTORS = [[5, 12], [7, 7], [8, 3], [11, 8]]
EDIT = {"index": 1, "value": 4}


def target(g):
    expr = ast.parse(g["formula"], mode="eval").body
    first = float(calculate(expr, 1, EDIT["value"]))
    checks = [float(calculate(expr, *v)) for v in VECTORS]
    assert min(checks) < 0 < max(checks) and 0 in checks
    return {**g, "firstEdit": {**EDIT, "expected": first}, "expected": checks}


def input_data(original, goals):
    items = []
    for control in (True, False):
        for gid, g in goals.items():
            for a in ARMS:
                r = original[gid, a]
                items.append(
                    {
                        "arm": a,
                        "id": gid,
                        "control": control,
                        "raw": render(g, a) if control else r["raw"],
                        "finish": "stop" if control else r["finish"],
                    }
                )
    return {"vectors": VECTORS, "edit": EDIT, "items": items}


def run(log, archive=None):
    study = summarize(log)
    assert (
        study["mode"] == "qwen" and study["matchedGoals"] == 48 and not study["missing"]
    )
    original = {key(r): r for r in records(log) if r["event"] == "trial"}
    goals = {g["id"]: target(g) for g in cases() if "음수" in g["text"]}
    assert set(goals) == {"A08", "B05", "B08", "B21", "B06"}
    inputs = input_data(original, goals)
    if archive:
        readback = archive["readback"]
    else:
        out = subprocess.run(
            ["node", HERE / "signs.mjs"],
            input=json.dumps(inputs).encode(),
            stdout=subprocess.PIPE,
            check=True,
        )
        readback = json.loads(out.stdout)
    assert readback["bundle"] == loads(HERE / "controls.json")["environment"]["bundle"]
    extra = {}
    controls = 0
    for item, r in zip(inputs["items"], readback["observations"], strict=True):
        gid, arm = key(item)
        assert key(r) == (gid, arm) and r["control"] == item["control"]
        ok = passes(goals[gid], r["row"])
        if r["control"]:
            assert ok, (gid, arm)
            controls += 1
        else:
            extra[gid, arm] = ok
    by_arm = {}
    for a in ARMS:
        signed = {g for g in goals if extra[g, a]}
        old = {g for g in goals if original[g, a]["score"]["passed"]}
        by_arm[a] = {
            "original": sorted(old),
            "additional": sorted(signed),
            "lost": sorted(old - signed),
            "both": sorted(old & signed),
        }
    result = {
        "source": sha(log),
        "controls": controls,
        "firstEdit": EDIT,
        "vectors": VECTORS,
        "expected": {
            gid: {"first": g["firstEdit"]["expected"], "readings": g["expected"]}
            for gid, g in goals.items()
        },
        "byArm": by_arm,
        "readback": readback,
    }
    if archive:
        assert result == archive
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("log", type=Path)
    p.add_argument("--check", type=Path)
    args = p.parse_args()
    if args.check:
        run(args.log, loads(args.check))
        print("25 positive controls and 25 archived replies checked")
    else:
        print(json.dumps(run(args.log), indent=2, ensure_ascii=False, allow_nan=False))
