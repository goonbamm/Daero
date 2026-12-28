"""Fourth and final independent record trial. Reuse the previous score definitions."""

import argparse
import json
import random
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
FACTORS = HERE.parent / "factors"
sys.path.insert(0, str(FACTORS))
import prepare as prior
from prepare import digest, kind, read, save

ARMS = ("published", "plus", "pooled", "aligned")
TASKS = HERE / "goals.json"
SEED = 9901
BLOCKS = {
    "L": [
        ("점수", 69, 87, 55, 93),
        ("온도", 22, 29, 16, 25),
        ("횟수", 10, 7, 5, 15),
        ("시간", 12, 50, 35, 25),
    ],
    "M": [
        ("수량", 8, 17, 24, 14),
        ("금액", 5500, 17000, 4500, 9200),
        ("무게", 7, 19, 20, 13),
        ("거리", 12, 9, 16, 6),
    ],
}


def plan(name):
    # Same type matrix as the previous experiment, distinct prompt authors.
    items = prior.plan("J")
    for i, g in enumerate(items):
        g["id"] = name + g["id"][1:]
        if g.get("external"):
            continue
        unit, *cutoffs = BLOCKS[name][i // 8]
        g["unit"] = unit
        if g["condition"]:
            g["threshold"] = cutoffs[(i % 8) - 4]
        if name == "M":
            g["scope"] = "group" if g["scope"] == "all" else "all"
    return items


def cases(authors):
    rows = []
    for name in BLOCKS:
        for row, text in zip(plan(name), authors[name], strict=True):
            tag = row["id"]
            assert (
                isinstance(text, str)
                and 5 < len(text) <= 125
                and text == text.strip()
                and "\n" not in text
            ), tag
            assert 1 <= len(prior.gen.flow.tokens(text)) <= 48, tag
            t = row.get("threshold")
            assert re.findall(r"\d+", text) == ([] if t is None else [str(t)]), tag
            rows.append({**row, "text": text})
    assert len(rows) == len({r["text"] for r in rows}) == 80
    return rows


def load():
    goals = read(TASKS)
    assert goals == cases(
        {k: [r["text"] for r in goals if r["id"].startswith(k)] for k in BLOCKS}
    )
    return goals


def schedule(goals):
    rng = random.Random(SEED)
    result = []
    for author in BLOCKS:
        for k in ("single", "double", "held_single", "held_double", "external"):
            tags = [
                r["id"] for r in goals if r["id"].startswith(author) and kind(r) == k
            ]
            assert len(tags) == 8
            rng.shuffle(tags)
            for i, tag in enumerate(tags):
                result.append([tag, [ARMS[(i + j) % 4] for j in (0, 1, 3, 2)]])
    rng.shuffle(result)
    return result


def overlap(data, extra):
    repo = prior.previous.COMPARISON
    sys.path.insert(0, str(repo / "six"))
    from overlap import Goals, audit

    result = audit(TASKS, data, extra)
    index = Goals(load())
    for path in (
        repo / "six",
        repo / "transfer",
        HERE.parent / "width",
        prior.BASE,
        FACTORS,
    ):
        result["sources"][path.name] = index.scan(
            r["text"] for r in read(path / "goals.json")
        )
    result["sources"]["transfer_example"] = index.scan(
        [read(repo / "transfer/formats.json")["example"]]
    )
    result["sources"]["fragments"] = index.scan(
        x.replace("#", "123") for x, _ in prior.phrases()
    )
    result["sources"]["marked"] = index.scan(
        re.sub(r"[\[\]]", "", x)
        for parts in read(HERE / "local-phrases.json").values()
        for x in parts
    )
    return result


def manifest():
    stats = read(HERE / "overlap.json")
    assert stats["goals"]["sha256"] == digest(TASKS)
    assert all(n == 80 for n in stats["goals"]["unique"].values())
    assert all(not src["matches"] for src in stats["sources"].values())
    assert not stats["embedded"]["compact_substrings"]
    assert (
        stats["sources"]["public_flow_train"]
        == read(FACTORS / "overlap.json")["sources"]["public_flow_train"]
    )
    assert stats["sources"]["marked"]["rows"] == 336
    assert read(HERE / "controls.json") == read(FACTORS / "controls.json")
    files = [
        HERE / x
        for x in (
            "PROTOCOL.ko.md",
            "local-phrases.json",
            "positions.js",
            "fit.mjs",
            "calibrate.mjs",
            "model/calibration.json",
            "load.mjs",
            "study.py",
            "trial.mjs",
            "test.mjs",
            "report.py",
            "goals.json",
            "overlap.json",
            "controls.json",
            "model/pooled.json.gz",
            "model/aligned.json.gz",
            "model/training.json",
        )
    ]
    previous = prior.verify()
    files.extend(
        [FACTORS / "lock.json", FACTORS / "controls.json", FACTORS / "overlap.json"]
    )
    root = prior.ROOT
    return {
        "prior": previous,
        "files": {
            **read(FACTORS / "lock.json")["files"],
            **{str(p.relative_to(root)): digest(p) for p in sorted(files)},
        },
        "seed": SEED,
        "schedule": schedule(load()),
        "arms": list(ARMS),
    }


def verify():
    assert manifest() == read(HERE / "lock.json")
    return digest(HERE / "lock.json")


if __name__ == "__main__":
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
                prior.previous.oracle([g for g in load() if not g.get("external")]),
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
