"""Freeze independent goals and verify the answer keys without running any model."""

import argparse
import ast
import hashlib
import json
import math
import operator
import random
from collections import Counter
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
PILOT = HERE.parent / "pilot7.json"
ROOT = HERE.parents[2]
WEIGHT_SHA = "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597"
VERSION = "0.3.38"
VECTORS = ((9, 4), (12, 9), (12, 5), (18, 8))
SINGLE = ((12, 8), (12, 5))
OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
}
BASIC = dict(zip(("add", "sub", "mul", "div"), OPS, strict=True))
CATEGORIES = (*BASIC, "two", "many")
SEED = 37891
ARMS = ("genlet", "openui", "jsonRender", "a2ui", "outline")
SMALL = ("flow", "natural403")


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def loads(path):
    return json.loads(path.read_bytes())


def save(path, data):
    with path.open("x", encoding="utf-8") as f:
        print(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2), file=f)


def rotate(i, arms=ARMS):
    k = i % len(arms)
    return arms[k:] + arms[:k]


def calculate(node, a, b):
    if isinstance(node, ast.Name) and node.id in ("a", "b"):
        return Fraction(a if node.id == "a" else b)
    if isinstance(node, ast.Constant) and type(node.value) in (int, float):
        return Fraction(str(node.value))
    if isinstance(node, ast.BinOp) and type(node.op) in OPS:
        return OPS[type(node.op)](
            calculate(node.left, a, b), calculate(node.right, a, b)
        )
    raise ValueError("Only numeric constants, a, b and arithmetic are allowed")


def check(g):
    expr = ast.parse(g["formula"], mode="eval").body
    t = g["category"]
    n = sum(isinstance(x, ast.BinOp) for x in ast.walk(expr))
    assert {x.id for x in ast.walk(expr) if isinstance(x, ast.Name)} == {"a", "b"}
    assert (
        (n == 1 and t in BASIC and isinstance(expr.op, BASIC[t]))
        or (t == "two" and n == 2)
        or (t == "many" and 3 <= n <= 4)
    ), g["id"]
    assert len(g["inputs"]) == len(g["roles"]) == 2 and len(g["units"]) == 3
    assert all(
        isinstance(s, str) and s.strip()
        for s in [
            g["text"],
            g["out"],
            g["output"],
            *g["roles"],
            *g["inputs"],
            *g["units"],
        ]
    )
    for xy, oracle in zip(
        (*VECTORS, *SINGLE, (1, 1)),
        (*g["expected"], *g["expectedSingles"], g["initial"]),
        strict=True,
    ):
        exact = calculate(expr, *xy)
        assert math.isclose(exact, oracle, abs_tol=1e-9, rel_tol=1e-12), (
            g["id"],
            xy,
            oracle,
            exact,
        )
    # A single change from (1,1) must visibly affect the requested result.
    for i, xy in enumerate([(9, 1), (1, 4)]):
        first = calculate(expr, *xy)
        if abs(float(first) - g["initial"]) > 0.002:
            edit = {"index": i, "value": xy[i], "expected": float(first)}
            break
    else:
        raise ValueError("Need a discriminating first action for " + g["id"])
    # Equal rational values on these and additional probes define a sensitivity
    # grouping, not a proof of identity between arbitrary algebraic expressions.
    key = tuple(
        str(calculate(expr, a, b))
        for a, b in (*VECTORS, *SINGLE, (1, 1), (2, 7), (19, 3), (5, 6), (3, 17))
    )
    return edit, key


def arrange(rows):
    assert len(rows) == len({g["text"] for g in rows}) == 48
    assert {g["id"] for g in rows} == {f"{s}{i:02}" for s in "AB" for i in range(1, 25)}
    buckets = {(cat, s): [] for cat in CATEGORIES for s in "AB"}
    groups = {}
    for g in sorted(rows, key=lambda g: g["id"]):
        edit, key = check(g)
        group = groups.setdefault(key, f"F{len(groups) + 1:02}")
        buckets[g["category"], g["id"][0]].append(
            {**g, "firstEdit": edit, "family": group}
        )
    rng = random.Random(SEED)
    for bucket in buckets.values():
        assert len(bucket) == 4
        rng.shuffle(bucket)
    ordered = []
    for i in range(8):
        block = [buckets[t, "AB"[(i + j) % 2]].pop() for j, t in enumerate(CATEGORIES)]
        rng.shuffle(block)
        ordered.extend(block)
    return ordered


def cases():
    goals = loads(HERE / "goals.json")
    assert goals == arrange(goals)
    pilot = loads(PILOT)
    assert (
        tuple(map(tuple, pilot["vectors"])) == VECTORS
        and tuple(pilot["formats"]) == ARMS
    )
    return goals


def files():
    paths = [
        HERE / n
        for n in (
            "goals.json",
            "overlap.json",
            "oracle.py",
            "controls.json",
            "overlap.py",
            "suite.py",
            "probe.js",
            "judge.mjs",
            "browser.mjs",
            "run.py",
            "PROTOCOL.ko.md",
            "stats.py",
        )
    ]
    paths.extend(
        [
            PILOT,
            HERE.parent / "package-lock.json",
            ROOT / "package-lock.json",
            ROOT / "public/widgets.css",
            ROOT / "research/scale/cpu/tune-natural-403/int8.json",
        ]
    )
    paths.extend(
        HERE.parent / n
        for n in (
            "score.js",
            "adapters.js",
            "react.js",
            "a2ui.js",
            "operators.js",
            "specs.js",
            "SIX-HOUR.ko.md",
        )
    )
    paths.extend(ROOT / "examples/model" / n for n in ("prefix.py", "worker.py"))
    paths.extend((ROOT / "public").glob("*.js"))
    return {str(p.relative_to(ROOT)): sha(p) for p in sorted(paths)}


def manifest():
    goals = cases()
    audit = loads(HERE / "overlap.json")
    assert audit["goals"]["sha256"] == sha(HERE / "goals.json")
    assert audit["goals"]["rows"] == 48 and all(
        n == 48 for n in audit["goals"]["unique"].values()
    )
    assert not any(item["matches"] for item in audit["sources"].values())
    assert sum(item["rows"] for item in audit["sources"].values()) == 376099
    assert not audit["embedded"]["compact_substrings"]
    oracle = loads(HERE / "controls.json")
    assert (
        oracle["checked"] == 240 and oracle["negative"] == 20 and not oracle["failed"]
    )
    return {
        "model": WEIGHT_SHA,
        "version": VERSION,
        "threads": 2,
        "context": 2048,
        "seed": 23,
        "temperature": 0,
        "max_tokens": 320,
        "seconds": 240,
        "repeat_penalty": 1.04,
        "order_seed": SEED,
        "assignments": [
            {"id": g["id"], "order": list(rotate(i))} for i, g in enumerate(goals)
        ],
        "categories": dict(Counter(g["category"] for g in goals)),
        "families": dict(Counter(g["family"] for g in goals)),
        "files": files(),
    }


def verify():
    if not __debug__:
        raise RuntimeError("Do not disable benchmark checks")
    if loads(HERE / "lock.json") != manifest():
        raise ValueError("Locked inputs, protocol or scoring code changed")
    return sha(HERE / "lock.json")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    a = p.add_mutually_exclusive_group(required=True)
    a.add_argument("--prepare", nargs=2, type=Path)
    a.add_argument("--lock", action="store_true")
    a.add_argument("--verify", action="store_true")
    args = p.parse_args()
    if not __debug__:
        raise RuntimeError("Enable Python assertions")
    if args.prepare:
        save(
            HERE / "goals.json",
            arrange([g for path in args.prepare for g in loads(path)]),
        )
        print("Checked", len(cases()), "new tasks")
    else:
        if args.lock:
            save(HERE / "lock.json", manifest())
        print(verify())
