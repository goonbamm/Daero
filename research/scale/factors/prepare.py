"""Set the test matrix and verify the first-exposure record study."""

import argparse
import itertools
import random
import re
import sys
from pathlib import Path

from examples import phrases

HERE = Path(__file__).resolve().parent
SCALE = HERE.parent
ROOT = SCALE.parents[1]
BASE = SCALE / "projection"
sys.path.insert(0, str(BASE))
import design as previous
from design import digest, gen, read, save

TASKS = HERE / "goals.json"
ARMS = ("published", "projected", "corpus", "plus")
SEED = 719
BLOCKS = {
    "J": [
        ("금액", 8500, 12000, 3200, 6500),
        ("거리", 6, 12, 8, 19),
        ("온도", 19, 28, 23, 16),
        ("횟수", 6, 12, 8, 10),
    ],
    "K": [
        ("시간", 25, 45, 15, 70),
        ("수량", 14, 23, 18, 9),
        ("점수", 75, 90, 64, 82),
        ("무게", 15, 26, 12, 17),
    ],
}
SINGLE = ["sum", "mean", "max", "min"]
DOUBLE = [["min", "max"], ["sum", "mean"], ["mean", "min"], ["sum", "max"]]


def plan(author):
    rows = []
    for j, (unit, *bounds) in enumerate(BLOCKS[author]):
        choices = [
            [SINGLE[j]],
            [SINGLE[(j + 1) % 4]],
            DOUBLE[j],
            DOUBLE[(j + 1) % 4],
            ["max"],
            ["count"],
            ["max", "mean"],
            ["count", "sum"],
        ]
        for i, metrics in enumerate(choices):
            rows.append(
                {
                    "id": f"{author}{len(rows) + 1:02d}",
                    "unit": unit,
                    "metrics": metrics,
                    "scope": "group" if (i + j) % 2 else "all",
                    "condition": None if i < 4 else "ge" if i % 2 == 0 else "gt",
                    "threshold": None if i < 4 else bounds[i - 4],
                }
            )
    rows.extend({"id": f"{author}{i:02d}", "external": True} for i in range(33, 41))
    return rows


def cases(authors):
    goals = []
    for name in BLOCKS:
        for row, text in zip(plan(name), authors[name], strict=True):
            assert (
                isinstance(text, str)
                and 5 < len(text) <= 125
                and text == text.strip()
                and "\n" not in text
            ), row["id"]
            assert 1 <= len(gen.flow.tokens(text)) <= 48, row["id"]
            t = row.get("threshold")
            assert re.findall(r"\d+", text) == ([] if t is None else [str(t)]), row[
                "id"
            ]
            goals.append({**row, "text": text})
    assert len(goals) == len({x["text"] for x in goals}) == 80
    return goals


def load():
    goals = read(TASKS)
    assert goals == cases(
        {a: [g["text"] for g in goals if g["id"].startswith(a)] for a in BLOCKS}
    )
    return goals


def kind(g):
    if g.get("external"):
        return "external"
    return ("held_" if g["condition"] else "") + (
        "single" if len(g["metrics"]) == 1 else "double"
    )


def overlap(data, extra):
    sys.path.insert(0, str(previous.COMPARISON / "six"))
    from overlap import Goals, audit

    result = audit(TASKS, data, extra)
    index = Goals(load())
    for path in (
        previous.COMPARISON / "six",
        previous.COMPARISON / "transfer",
        SCALE / "width",
        BASE,
    ):
        result["sources"][path.name] = index.scan(
            r["text"] for r in read(path / "goals.json")
        )
    result["sources"]["transfer_example"] = index.scan(
        [read(previous.COMPARISON / "transfer/formats.json")["example"]]
    )
    result["sources"]["fragments"] = index.scan(
        x.replace("#", "123") for x, _ in phrases()
    )
    return result


def schedule(goals):
    # Balanced Latin square also balances immediate predecessors.
    rng = random.Random(SEED)
    orders = [[ARMS[(i + j) % 4] for j in (0, 1, 3, 2)] for i in range(4)]
    runs = []
    for name, k in itertools.product(
        BLOCKS, ("single", "double", "held_single", "held_double", "external")
    ):
        ids = [g["id"] for g in goals if g["id"].startswith(name) and kind(g) == k]
        assert len(ids) == 8
        rng.shuffle(ids)
        runs.extend([[key, order] for key, order in zip(ids, orders * 2, strict=True)])
    rng.shuffle(runs)
    return runs


def manifest():
    goals = load()
    checks = read(HERE / "overlap.json")
    assert checks["goals"]["sha256"] == digest(TASKS)
    assert all(n == 80 for n in checks["goals"]["unique"].values())
    assert all(not x["matches"] for x in checks["sources"].values())
    assert not checks["embedded"]["compact_substrings"]
    prior = read(BASE / "overlap.json")
    source = read(HERE / "model/training.json")["source"]
    assert (
        checks["sources"]["public_flow_train"]["sha256"]
        == source["texts"]
        == prior["sources"]["public_flow_train"]["sha256"]
    )
    assert prior["withheld"]["public"] == {
        "rows": 32768,
        "hits": {"ge max": 0, "gt count": 0},
    }
    assert read(HERE / "controls.json") == {
        "correct": 64,
        "declined": 64,
        "unit": 64,
        "metric": 64,
        "scope": 64,
        "condition": 32,
        "threshold": 32,
        "external": 16,
    }
    files = [
        HERE / x
        for x in (
            "PROTOCOL.ko.md",
            "phrases.json",
            "reader.js",
            "fit.mjs",
            "load.mjs",
            "test-reader.mjs",
            "examples.py",
            "prepare.py",
            "goals.json",
            "overlap.json",
            "controls.json",
            "trial.mjs",
            "analyze.py",
        )
    ]
    files.extend(
        HERE / "model" / x for x in ("corpus.json.gz", "plus.json.gz", "training.json")
    )
    files.extend(
        BASE / x
        for x in (
            "design.py",
            "judge.mjs",
            "project.js",
            "pair.mjs",
            "attach.mjs",
            "lock.json",
            "overlap.json",
            "goals.json",
        )
    )
    files.extend((ROOT / "public").glob("*.js"))
    files.extend(
        SCALE.parent / "flow" / x
        for x in (
            "reading.json",
            "data.py",
            "augment.py",
            "pilot.json",
            "review.json",
            "colloquial.json",
        )
    )
    files.extend([SCALE / "generate.py", previous.COMPARISON / "six/overlap.py"])
    return {
        "prior": previous.verify(),
        "schedule": schedule(goals),
        "seed": SEED,
        "arms": list(ARMS),
        "files": {str(f.relative_to(ROOT)): digest(f) for f in sorted(files)},
    }


def verify():
    assert manifest() == read(HERE / "lock.json")
    return digest(HERE / "lock.json")


if __name__ == "__main__":
    import json

    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--spec", type=Path)
    mode.add_argument("--authors", type=Path)
    mode.add_argument("--oracle", action="store_true")
    mode.add_argument("--overlap", action="store_true")
    mode.add_argument("--freeze", action="store_true")
    p.add_argument("--data", type=Path)
    p.add_argument("--extra", type=Path)
    a = p.parse_args()
    if a.spec:
        for name in BLOCKS:
            save(a.spec / ("spec-" + name + ".json"), plan(name))
    elif a.authors:
        save(TASKS, cases({k: read(a.authors / (k + ".json")) for k in BLOCKS}))
    elif a.oracle:
        print(
            json.dumps(
                previous.oracle([g for g in load() if not g.get("external")]),
                ensure_ascii=False,
            )
        )
    elif a.overlap:
        current = overlap(a.data, a.extra)
        path = HERE / "overlap.json"
        if path.exists():
            assert current == read(path)
        else:
            save(path, current)
    elif a.freeze:
        save(HERE / "lock.json", manifest())
    else:
        print(verify())
