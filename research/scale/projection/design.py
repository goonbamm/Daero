"""Prepare the sealed projection test. No neural inference or imports of Torch."""

import argparse
import hashlib
import itertools
import json
import random
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCALE = HERE.parent
ROOT = SCALE.parents[1]
COMPARISON = SCALE.parent / "comparison"
sys.path.insert(0, str(SCALE))
import generate as gen  # isort: skip

TASKS = HERE / "goals.json"
BLOCKS = {
    "G": [("금액", 7000, 15000), ("수량", 12, 20), ("시간", 30, 45), ("온도", 18, 26)],
    "H": [("거리", 8, 16), ("무게", 10, 25), ("점수", 60, 80), ("횟수", 5, 12)],
}
METRICS = [
    ["sum"],
    ["mean"],
    ["min"],
    ["max"],
    ["min", "max"],
    ["sum", "mean"],
    ["max"],
    ["count"],
]
MODELS = ("published", "228k", "2m")
ARMS = ("original", "projected")
SEED = 407


def read(path):
    return json.loads(path.read_bytes())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save(path, value):
    with path.open("x", encoding="utf8") as dest:
        print(
            json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False), file=dest
        )


def cases(authors):
    result = []
    for key, blocks in BLOCKS.items():
        texts = authors[key]
        assert len(texts) == 32
        for j, (unit, eq, strict) in enumerate(blocks):
            for k, metrics in enumerate(METRICS):
                i = 8 * j + k
                seq = f"{key}{i + 1:02d}"
                text = texts[i]
                test = "ge" if k == 6 else "gt" if k == 7 else None
                threshold = eq if k == 6 else strict if k == 7 else None
                scope = "group" if (j + k) % 2 else "all"
                assert (
                    isinstance(text, str)
                    and text == text.strip()
                    and 5 < len(text) <= 100
                    and "\n" not in text
                ), seq
                assert 1 <= len(gen.flow.tokens(text)) <= 48, seq
                assert re.findall(r"\d+", text) == (
                    [] if threshold is None else [str(threshold)]
                ), seq
                result.append(
                    {
                        "id": seq,
                        "unit": unit,
                        "metrics": metrics,
                        "scope": scope,
                        "condition": test,
                        "threshold": threshold,
                        "text": text,
                    }
                )
    assert len({g["text"] for g in result}) == 64
    return result


def load():
    rows = read(TASKS)
    authors = {k: [x["text"] for x in rows if x["id"].startswith(k)] for k in BLOCKS}
    assert rows == cases(authors)
    return rows


def vectors(g):
    t = g["threshold"]
    if t is None:
        return [5, 4, 16, 11, 1, 2, 23, 21]
    if g["condition"] == "ge":
        return [t - 2, t - 1, t - 3, t - 2, t, t + 3, t - 1, t + 2]
    return [t - 3, t, t, t - 2, t + 2, t + 3, t, t + 2]


def expected(g):
    def values(xs):
        filtered = [
            v
            for v in xs
            if g["threshold"] is None
            or (v >= g["threshold"] if g["condition"] == "ge" else v > g["threshold"])
        ]
        if not filtered and g["scope"] == "group":
            return None

        def one(which):
            if not filtered:
                return 0
            if which == "mean":
                return sum(filtered) / len(filtered)
            return {"sum": sum, "min": min, "max": max, "count": len}[which](filtered)

        return [one(m) for m in g["metrics"]]

    readings = []
    for n in (4, 8):
        raw = vectors(g)[:n]
        if g["scope"] == "all":
            readings.append(values(raw))
        else:
            rows = []
            for j, key in enumerate("가나"):
                r = values(raw[j::2])
                if r is not None:
                    rows.append([key, *r])
            readings.append(rows)
    return readings


def oracle(goals):
    result = []
    for row in goals:
        names = row["metrics"]
        t = row["threshold"]
        nodes = gen.flow.record(
            row["unit"],
            names[0],
            int(row["scope"] == "group"),
            extra=names[1] if len(names) > 1 else None,
            where=(row["condition"], t) if t is not None else None,
        )
        if t is not None:
            nodes[5]["at"] = gen.flow.tokens(row["text"]).index(str(t))
        assert gen.flow.allowed(nodes) == (t is None)
        result.append(
            {
                "id": row["id"],
                "nodes": nodes,
                "values": vectors(row),
                "expected": expected(row),
            }
        )
    return result


def pairing(goals):
    rng = random.Random(SEED)
    ids = []
    # Balance order within each author, simple/compound/conditional group
    # and across the full set. The two answers for each prompt stay adjacent.
    for author in BLOCKS:
        for k in ("single", "double", "held"):
            group = [g["id"] for g in goals if g["id"][0] == author and kind(g) == k]
            assert len(group) in (8, 16)
            rng.shuffle(group)
            ids.extend([tag, ARMS[i % 2]] for i, tag in enumerate(group))
    rng.shuffle(ids)
    return ids


def kind(goal):
    return (
        "held"
        if goal["condition"]
        else "double"
        if len(goal["metrics"]) == 2
        else "single"
    )


def overlap(data, extra):
    sys.path.insert(0, str(COMPARISON / "six"))
    from augment import augment
    from overlap import Goals, audit

    result = audit(TASKS, data, extra)
    index = Goals(load())
    for name, folder in [
        ("six", COMPARISON / "six"),
        ("transfer", COMPARISON / "transfer"),
        ("width", SCALE / "width"),
    ]:
        result["sources"][name] = index.scan(
            r["text"] for r in read(folder / "goals.json")
        )
    result["sources"]["transfer_example"] = index.scan(
        [read(COMPARISON / "transfer/formats.json")["example"]]
    )

    def count(graphs, n):
        stats = {"ge max": 0, "gt count": 0}
        for i, graph in enumerate(graphs, 1):
            ops = {node["op"] for node in graph}
            for key in stats:
                if set(key.split()) <= ops:
                    stats[key] += 1
        assert i == n and not any(stats.values())
        return {"rows": n, "hits": stats}

    public = itertools.chain(
        gen.flow.training("teacher", 20480, 403), augment(12288, 803)
    )
    result["withheld"] = {"public": count((g for _, g in public), 32768)}
    with (data / "train.jsonl").open("rb") as stream:
        result["withheld"]["scale"] = count(
            (json.loads(line)["graph"] for line in stream), 300000
        )
    return result


def manifest():
    if not __debug__:
        raise RuntimeError("Enable assertions")
    goals = load()
    report = read(HERE / "overlap.json")
    assert report["goals"]["sha256"] == digest(TASKS)
    assert all(c == 64 for c in report["goals"]["unique"].values())
    assert (
        sum(row["rows"] for row in report["sources"].values())
        == 376099 + 48 + 24 + 64 + 1
    )
    assert not any(row["matches"] for row in report["sources"].values())
    assert not report["embedded"]["compact_substrings"]
    for k, n in (("public", 32768), ("scale", 300000)):
        assert report["withheld"][k] == {
            "rows": n,
            "hits": {"ge max": 0, "gt count": 0},
        }
    files = [
        HERE / f
        for f in (
            "PROTOCOL.ko.md",
            "project.js",
            "pair.mjs",
            "attach.mjs",
            "test-project.mjs",
            "design.py",
            "goals.json",
            "overlap.json",
            "controls.json",
            "judge.mjs",
            "run.mjs",
            "test-judge.mjs",
            "cpu.py",
            "results.py",
        )
    ]
    files += [
        SCALE / "replay.mjs",
        SCALE / "width/infer.py",
        SCALE / "width/lock.json",
        SCALE / "cpu/weights.zip",
        SCALE / "generate.py",
        SCALE / "evaluate.py",
        SCALE / "train_scale.py",
        COMPARISON / "six/overlap.py",
    ]
    files += list((ROOT / "public").glob("*.js"))
    files += [
        SCALE.parent / "flow" / f
        for f in ("reading.json", "data.py", "augment.py", "parity.py")
    ]
    return {
        "schedule": pairing(goals),
        "seed": SEED,
        "models": list(MODELS),
        "files": {str(p.relative_to(ROOT)): digest(p) for p in sorted(files)},
        "weights": {name: weight_hash(name) for name in MODELS},
    }


def weight_hash(name):
    from zipfile import ZipFile

    if name == "published":
        return digest(ROOT / "public/flow-weights.js")
    if name == "228k":
        with ZipFile(SCALE / "cpu/weights.zip") as z:
            return hashlib.sha256(z.read("js-228k-300000-403/candidate.js")).hexdigest()
    assert name == "2m"
    return read(SCALE / "width/2m/packed.json")["json"]


def verify():
    m = manifest()
    assert m == read(HERE / "lock.json")
    return digest(HERE / "lock.json")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    group = p.add_mutually_exclusive_group()
    group.add_argument("--authors", type=Path)
    group.add_argument("--oracle", action="store_true")
    group.add_argument("--overlap", action="store_true")
    group.add_argument("--freeze", action="store_true")
    p.add_argument("--data", type=Path)
    p.add_argument("--extra", type=Path)
    a = p.parse_args()
    if a.authors:
        save(TASKS, cases({k: read(a.authors / (k + ".json")) for k in BLOCKS}))
    elif a.oracle:
        print(json.dumps(oracle(load()), ensure_ascii=False))
    elif a.overlap:
        result = overlap(a.data, a.extra)
        file = HERE / "overlap.json"
        if file.exists():
            assert result == read(file)
        else:
            save(file, result)
        print("Checked prompt overlap and held-out operations")
    elif a.freeze:
        save(HERE / "lock.json", manifest())
    else:
        print(verify())
