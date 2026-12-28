"""Compare archived display expressions with the frozen answer functions."""

import argparse
import hashlib
import json
import math
import re
import subprocess
from pathlib import Path

from rational import SYMBOLS, formula

HERE = Path(__file__).resolve().parent
LAB = HERE.parent
RESULTS = LAB.parents[0] / "results/comparison"
STUDIES = {
    "six": ("qwen", 2, LAB / "pilot7.json"),
    "transfer": ("three", 3, LAB / "transfer/formats.json"),
}
NAMES = {
    "genlet": "Daero program",
    "openui": "OpenUI Lang",
    "jsonRender": "json-render",
    "a2ui": "A2UI Lit",
    "outline": "Daero outline",
    "compact": "Daero compact",
}
BINARY = {"add": "+", "sub": "-", "mul": "*", "div": "/"}


def read(path):
    return json.loads(path.read_bytes())


def variables(order, count):
    if len(order) != count or len(set(order)) != count:
        raise ValueError("Invalid field bindings")
    return order


def structured(kind, source):
    obj = json.loads(source)
    if kind == "jsonRender":
        elements = obj["elements"]
        children = [elements[key] for key in elements[obj["root"]]["children"]]
        order = [
            x["props"]["value"]["$bindState"] for x in children if x["type"] == "Field"
        ]
        (root,) = [x["props"]["value"] for x in children if x["type"] == "Result"]
        ref, call, left, right = "$state", "$computed", "a", "b"
    elif kind == "a2ui":
        components = {x["id"]: x for x in obj["createSurface"]["components"]}
        children = [components[key] for key in components["root"]["children"]]
        order = [x["value"]["@path"] for x in children if x["component"] == "TextField"]
        (root,) = [
            x["text"]
            for x in children
            if x["component"] == "Text" and isinstance(x["text"], dict)
        ]
        ref, call, left, right = "@path", "@call", "x", "y"
    else:
        raise ValueError("Invalid JSON format")
    variables(order, 2)

    def expr(node):
        if type(node) in (int, float, str):
            raw = str(node)
            if not re.fullmatch(r"-?[0-9]+(?:\.[0-9]+)?", raw):
                raise ValueError("Invalid decimal")
            return raw
        if ref in node:
            return SYMBOLS[order.index(node[ref])]
        a = node["args"]
        return "(" + expr(a[left]) + BINARY[node[call]] + expr(a[right]) + ")"

    return formula(expr(root), "ab")


def display(item, count):
    """Read only the admitted, active arithmetic subset in declared field order."""
    source = item["source"]
    if item["arm"] == "genlet":
        lines = [line.strip() for line in source.strip().splitlines() if line.strip()]
        order = [v[4:].split("=", 1)[0].strip() for v in lines if v.startswith("num ")]
        if not lines[-1].startswith("show "):
            raise ValueError("No output")
        text = lines[-1].split("=", 1)[1].strip()
        if "let _ready = true" in lines:
            m = re.fullmatch(r'_ready\?\((.*)\):"—"', text)
            if not m:
                raise ValueError("Unexpected outline output")
            text = m[1]
        return formula(text, variables(order, count))
    if item["arm"] == "openui":
        # Mask only literal display captions. Read control bindings in source
        # order and preserve the exact parentheses around the result.
        simple = re.sub(r'"[^"\r\n]*"', '""', source)
        order = re.findall(r'\bField\s*\(\s*""\s*,\s*(\$\w+)\s*\)', simple)
        start = re.search(r'\bResult\s*\(\s*""\s*,', simple)
        if not start:
            raise ValueError("No numeric result")
        body = simple[start.end() :]
        depth = 0
        for i, ch in enumerate(body):
            if ch == "(":
                depth += 1
            if ch == ")":
                if not depth:
                    return formula(body[:i], variables(order, count))
                depth -= 1
        raise ValueError("Unbalanced expression")
    return structured(item["arm"], source)


def observations(study, goal, row):
    _, n, config = STUDIES[study]
    options = read(config)
    expected = goal["expected"]
    single = options["singles"] if n == 3 else [[12, 8], [12, 5]]
    edit = list(row["initial"])
    key_edit = [1] * n
    edit[goal["firstEdit"]["index"]] = goal["firstEdit"]["value"]
    key_edit[goal["firstEdit"]["index"]] = goal["firstEdit"]["value"]
    # Independent values from the reference key are checked at the same time.
    yield (
        row["initial"],
        row["initialResult"],
        goal["initial"] if row["initial"] == [1] * n else None,
    )
    for value in row["first"]:
        yield edit, value, goal["firstEdit"]["expected"] if edit == key_edit else None
    yield from zip(options["vectors"], row["readings"], expected, strict=True)
    yield options["vectors"][-1], row["retained"], expected[-1]
    yield from zip(single, row["singles"], goal["expectedSingles"], strict=True)


def collect(study):
    stream, n, _ = STUDIES[study]
    goals = {g["id"]: g for g in read(LAB / study / "goals.json")}
    log = RESULTS / study / (stream + ".jsonl")
    extras = read(log.parent / "labels.json")
    assert extras["source"] == hashlib.sha256(log.read_bytes()).hexdigest()
    extra = {x["id"]: x for x in extras["openui"]["observations"]}
    active = []
    for number, line in enumerate(log.read_bytes().splitlines(), 1):
        r = json.loads(line)
        if r["event"] != "trial":
            continue
        assert r["sha256"] == hashlib.sha256(r["raw"].encode()).hexdigest()
        r["line"] = number
        added = r["score"]["reason"] == "gate"
        if added:
            if r["arm"] != "openui" or r["id"] not in extra:
                continue
            record = extra.pop(r["id"])
            assert r["sha256"] == record["sha256"] and record["score"]["passed"]
            r["row"] = record["row"]
        active.append((r, added))
    assert not extra
    args = [
        {"three": n == 3, "arm": r["arm"], "raw": r["raw"], "supplemental": extra}
        for r, extra in active
    ]
    inputs = subprocess.run(
        ["node", HERE / "lower.mjs"],
        input=json.dumps(args).encode(),
        check=True,
        stdout=subprocess.PIPE,
    )
    lowered = json.loads(inputs.stdout)
    assert len(active) == (217 if n == 2 else 88)
    entries = []
    for (r, added), source in zip(active, lowered, strict=True):
        g = goals[r["id"]]
        ref, _ = formula(g["formula"], SYMBOLS[:n])
        out = {
            "id": g["id"],
            "line": r["line"],
            "arm": r["arm"],
            "supplement": added,
            "original": r["score"]["reason"],
            "reference": g["formula"],
        }
        generated, text = display(source, n)
        errors = []
        checks = 0
        for i, (values, seen, truth) in enumerate(observations(study, g, r["row"])):
            if truth is not None:
                assert abs(float(ref.evaluate(values)) - truth) < 1e-8
            try:
                predicted = float(generated.evaluate(values))
                correct = (
                    type(seen) in (int, float)
                    and math.isfinite(predicted)
                    and abs(predicted - seen) <= 1e-3
                )
            except ZeroDivisionError:
                correct = False
            if not correct:
                errors.append(i)
            checks += 1
        out.update(
            expression=text,
            checks=checks,
            discrepancies=errors,
            equivalent=generated.agrees(ref),
        )
        assert not errors and checks == n + 8, out
        if r["score"]["passed"] or added:
            assert out["equivalent"], out
        elif out["equivalent"]:
            assert out["original"] in ("inputs", "order", "output", "labels", "initial")
            if out["original"] == "initial":
                assert r["row"]["initial"] != [1] * n
        entries.append(out)
    return entries


def data():
    result = {key: collect(key) for key in STUDIES}
    rows = [x for values in result.values() for x in values]
    assert len(rows) == 305 and sum(x["checks"] for x in rows) == 3138
    assert sum(x["original"] == "pass" for x in rows) == 226
    assert sum(x["supplement"] for x in rows) == 6
    return result


def encode(values):
    return json.dumps(values, ensure_ascii=False, allow_nan=False, indent=2) + "\n"


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    a = p.parse_args()
    if not __debug__:
        p.error("Enable assertions")
    result = data()
    if a.check:
        assert result == read(HERE / "expressions.json")
        print(
            "Verified archived arithmetic against the declared formulas and recorded readings."
        )
    else:
        print(encode(result), end="")
