"""Validate the independent three-field probes and freeze source hashes."""

import argparse
import ast
import math
import random
import re
import sys
from collections import Counter
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "six"))
from suite import OPS, loads, save, sha, verify

PILOT = HERE / "formats.json"
ARMS = tuple(loads(PILOT)["formats"])
ORDER_SEED = 88221


def reference(node, variables):
    if isinstance(node, ast.Name):
        return Fraction(variables[node.id])
    if type(node) is ast.Constant and type(node.value) in (int, float):
        return Fraction(str(node.value))
    if type(node) is ast.BinOp and type(node.op) in OPS:
        return OPS[type(node.op)](
            reference(node.left, variables), reference(node.right, variables)
        )
    raise ValueError("Invalid reference expression")


def validate(g):
    # The judge ignores whitespace, including in label alternatives. Preserve
    # optional spaces as regex before compaction ("구간 ?1" must not lose 간).
    def pattern(raw):
        return raw.replace(" ?", r"\s?")

    g = {**g, "roles": list(map(pattern, g["roles"])), "out": pattern(g["out"])}
    root = ast.parse(g["formula"], mode="eval").body
    settings = loads(PILOT)
    assert {n.id for n in ast.walk(root) if isinstance(n, ast.Name)} == {"a", "b", "c"}
    ops = sum(isinstance(n, ast.BinOp) for n in ast.walk(root))
    assert ops in (2, 3, 4), g["id"]
    assert len(g["roles"]) == len(g["inputs"]) == 3
    assert len(set(g["inputs"])) == 3 and len(g["units"]) == 4
    for expected, value in zip(
        [*g["roles"], g["out"]], [*g["inputs"], g["output"]], strict=True
    ):
        rule = re.compile("".join(expected.split()), re.IGNORECASE)
        assert not rule.search("") and rule.search("".join(value.split())), (
            g["id"],
            value,
        )
    assert all(
        s.strip()
        for s in [
            g["text"],
            g["output"],
            g["out"],
            *g["roles"],
            *g["inputs"],
            *g["units"],
        ]
    )

    def calc(xyz):
        return reference(root, dict(zip("abc", xyz, strict=True)))

    probes = [[1, 1, 1], *settings["vectors"], *settings["singles"]]
    answers = [g["initial"], *g["expected"], *g["expectedSingles"]]
    assert len(g["expected"]) == 4 and len(g["expectedSingles"]) == 3
    for xyz, answer in zip(probes, answers, strict=True):
        x = calc(xyz)
        assert math.isclose(x, answer, abs_tol=1e-8, rel_tol=1e-12), (
            g["id"],
            xyz,
            answer,
            x,
        )
    for i, v in enumerate([9, 4, 2]):
        values = [1, 1, 1]
        values[i] = v
        result = float(calc(values))
        if abs(result - g["initial"]) > 0.002:
            edit = {"index": i, "value": v, "expected": result}
            break
    else:
        raise ValueError("No measurable first edit")
    fingerprint = tuple(
        str(calc(row)) for row in probes + [[17, 10, 7], [6, 5, 1], [23, 11, 2]]
    )
    return {**g, "operations": ops, "firstEdit": edit}, fingerprint


def arrange(rows):
    assert {g["id"] for g in rows} == {
        f"{author}{i:02d}" for author in "CD" for i in range(1, 13)
    }
    assert len(rows) == len({g["text"] for g in rows}) == 24
    groups = {}
    buckets = {(author, ops): [] for author in "CD" for ops in range(2, 5)}
    randomizer = random.Random(ORDER_SEED)
    for raw in sorted(rows, key=lambda g: g["id"]):
        goal, fingerprint = validate(raw)
        goal["family"] = groups.setdefault(fingerprint, f"T{len(groups) + 1:02d}")
        buckets[(raw["id"][0], goal["operations"])].append(goal)
    for bucket in buckets.values():
        assert len(bucket) == 4
        randomizer.shuffle(bucket)
    result = []
    for _ in range(4):
        block = [bucket.pop() for bucket in buckets.values()]
        randomizer.shuffle(block)
        result.extend(block)
    return result


def prepare(a, b, data, extra):
    path = HERE / "goals.json"
    goals = arrange(loads(a) + loads(b))
    save(path, goals)
    save(HERE / "overlap.json", compare(path, data, extra))


def compare(path, data, extra):
    from overlap import Goals, audit

    goals = loads(path)
    result = audit(path, data, extra)
    previous = loads(HERE.parent / "six/goals.json")
    result["sources"]["six_goals"] = Goals(goals).scan(g["text"] for g in previous)
    result["sources"]["transfer_example"] = Goals(goals).scan([loads(PILOT)["example"]])
    return result


def manifest():
    if not __debug__:
        raise RuntimeError("Enable verification")
    tasks = loads(HERE / "goals.json")
    assert tasks == arrange(tasks)
    report = loads(HERE / "overlap.json")
    assert report["goals"]["sha256"] == sha(HERE / "goals.json")
    assert all(n == 24 for n in report["goals"]["unique"].values())
    assert sum(r["rows"] for r in report["sources"].values()) == 376099 + 48 + 1
    assert not any(r["matches"] for r in report["sources"].values())
    assert not report["embedded"]["compact_substrings"]
    controls = loads(HERE / "controls.json")
    assert controls["failed"] == 0 and controls["checked"] == 168
    for k in ("browser", "node"):
        assert (
            controls["environment"][k]
            == loads(HERE.parent / "six/controls.json")["environment"][k]
        )
    files = [
        "PROTOCOL.ko.md",
        "compact.js",
        "dom.js",
        "browser.mjs",
        "score.mjs",
        "protocol.py",
        "formats.json",
        "goals.json",
        "overlap.json",
        "controls.json",
        "collect.py",
        "analyze.py",
        "test_score.mjs",
        "../six/audit.py",
    ]
    return {
        "primaryLock": verify(),
        "files": {file: sha(HERE / file) for file in files},
        "orderSeed": ORDER_SEED,
        "families": dict(Counter(g["family"] for g in tasks)),
        "arms": list(ARMS),
        "trials": len(tasks) * len(ARMS),
    }


def check_lock():
    path = HERE / "lock.json"
    if manifest() != loads(path):
        raise ValueError("Transfer lock mismatch")
    return sha(path)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--prepare", nargs=2, type=Path)
    p.add_argument("--data", type=Path)
    p.add_argument("--extra", type=Path)
    p.add_argument("--lock", action="store_true")
    p.add_argument("--overlap", action="store_true")
    a = p.parse_args()
    if a.prepare:
        prepare(*a.prepare, a.data, a.extra)
    elif a.overlap:
        assert compare(HERE / "goals.json", a.data, a.extra) == loads(
            HERE / "overlap.json"
        )
        print("No normalized prompt matches")
    else:
        if a.lock:
            save(HERE / "lock.json", manifest())
        print(check_lock())
