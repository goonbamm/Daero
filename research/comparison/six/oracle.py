"""Construct known-correct programs from author keys, never sent to Qwen.
Run offline before measurement to catch renderer limitations and scoring bugs.
Use --all for all 48 x 5 controls plus negative controls. No checkpoint needed.
"""

import argparse
import ast
import json
from time import perf_counter_ns

from run import Worker
from suite import ARMS, PILOT, cases, loads

NAMES = {
    ast.Add: ("add", "+"),
    ast.Sub: ("sub", "-"),
    ast.Mult: ("mul", "*"),
    ast.Div: ("div", "/"),
}


def expression(node, arm, labels):
    lit = arm == "a2ui"
    structured = lit or arm == "jsonRender"
    if isinstance(node, ast.Name):
        if structured:
            return {"@path" if lit else "$state": "/" + node.id}
        return "$" + node.id if arm == "openui" else labels[int(node.id == "b")]
    if isinstance(node, ast.Constant):
        return node.value if arm == "jsonRender" else str(node.value)
    name, symbol = NAMES[type(node.op)]
    x = expression(node.left, arm, labels)
    y = expression(node.right, arm, labels)
    if structured:
        return {
            "@call" if lit else "$computed": name,
            "args": {"x" if lit else "a": x, "y" if lit else "b": y},
        }
    return f"({x} {symbol} {y})"


def render(g, arm):
    def label(s):
        raw = s.replace(" ", "")
        return ("값" + raw) if raw[0].isdigit() else raw

    a, b = map(label, g["inputs"])
    out = label(g["output"])
    expr = expression(ast.parse(g["formula"], mode="eval").body, arm, [a, b])
    if arm == "genlet":
        return f"app 검사\nnum {a} = 1\nnum {b} = 1\nshow {out} = {expr}"
    if arm == "outline":
        return f"{a}#1 {b}#1 | show {out}=" + expr.replace(" ", "")
    if arm == "openui":
        return f'root = Stack([Field("{a}",$a),Field("{b}",$b),Result("{out}",{expr})])\n$a = 1\n$b = 1'
    spec = json.loads(loads(PILOT)["formats"][arm][1])
    if arm == "jsonRender":
        nodes = spec["elements"]
        nodes["a"]["props"]["label"] = a
        nodes["b"]["props"]["label"] = b
        nodes["v"]["props"] = {"label": out, "value": expr}
    else:
        _, first, second, caption, result = spec["createSurface"]["components"]
        first["label"], second["label"], caption["text"], result["text"] = (
            a,
            b,
            out,
            expr,
        )
    return json.dumps(spec, ensure_ascii=False, separators=(",", ":"))


def collect(all_controls):
    goals = cases()
    worker = Worker()
    checked = 0
    failures = []

    def test(arm, g, raw, finish="stop"):
        req = {"id": g["id"], "arm": arm, "finish": finish, "raw": raw}
        observation = worker.measure(req, perf_counter_ns())
        if observation["score"]["passed"]:
            assert 0 < observation["actionMs"] < observation["checkedMs"]
        return observation

    try:
        for g in goals if all_controls else goals[:3]:
            for arm in ARMS:
                r = test(arm, g, render(g, arm))
                checked += 1
                if not r["score"]["passed"]:
                    failures.append([g["id"], arm, r["score"]["reason"]])
                    print("CONTROL FAILED", g["id"], arm, r, flush=True)
        # Negative checks distinguish calculation, order, schema and finish.
        simple = next(g for g in goals if g["category"] == "add")
        for arm in ARMS:
            answer = render(simple, arm)
            right_order = test(arm, simple, render({**simple, "formula": "a*b"}, arm))
            assert (
                not right_order["score"]["passed"]
                and not right_order["score"]["numeric"]
            )
            assert test(arm, simple, "invalid")["score"]["reason"] == "gate"
            assert (
                test(arm, simple, answer, "timeout")["score"]["reason"] == "generation"
            )
            wrong = render({**simple, "inputs": list(reversed(simple["inputs"]))}, arm)
            swapped = test(arm, simple, wrong)["score"]
            assert swapped["reason"] == "order" and swapped["byLabel"]
        return {
            "environment": worker.info["environment"],
            "checked": checked,
            "failed": failures,
            "negative": 20,
        }
    finally:
        worker.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--all", action="store_true")
    data = collect(p.parse_args().all)
    print(json.dumps(data, ensure_ascii=False, indent=2))
    if data["failed"]:
        raise SystemExit(1)
