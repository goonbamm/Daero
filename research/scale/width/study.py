"""CPU width comparison on 64 independent recording goals. No training here."""

import argparse
import hashlib
import json
import sys
from itertools import product
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCALE = HERE.parent
ROOT = SCALE.parents[1]
COMPARISON = ROOT / "research/comparison"
sys.path[:0] = [str(SCALE), str(COMPARISON / "six")]

from pack import SOURCES, digest

from audit_fresh import matrix  # isort: skip

TASKS = HERE / "goals.json"
UNITS = {"E": ("금액", "거리", "수량", "온도"), "F": ("점수", "시간", "무게", "횟수")}
ARMS = {"228k": (32, 2, 228428), "2m": (264, 4, 1989772), "10m": (624, 8, 10050892)}
MODELS = (*ARMS, "published", "natural403")


def read(path):
    return json.loads(path.read_bytes())


def save(path, data):
    with path.open("x", encoding="utf-8") as f:
        print(json.dumps(data, ensure_ascii=False, allow_nan=False, indent=2), file=f)


def ordered(items):
    assert len(items) == 64 and len({r["text"] for r in items}) == 64
    by_id = {r["id"]: r for r in items}
    rows = []
    for author, units in UNITS.items():
        keys = product(units, ("sum", "mean", "min", "max"), ("all", "group"))
        for i, expected in enumerate(keys, 1):
            row = by_id[f"{author}{i:02d}"]
            assert set(row) == {"text", "id", "unit", "op", "scope"}
            assert (row["unit"], row["op"], row["scope"]) == expected
            assert row["text"].strip() == row["text"] and "\n" not in row["text"]
            rows.append(row)
    return rows


def compare(data, extra):
    # generate.py imports the historical Flow modules ahead of scale.
    sys.path.insert(0, str(COMPARISON / "six"))
    from overlap import Goals, audit

    tasks, _ = matrix(TASKS)
    index = Goals(tasks)
    report = audit(TASKS, data, extra)
    for folder in ("six", "transfer"):
        archive = read(COMPARISON / folder / "goals.json")
        report["sources"][folder] = index.scan(g["text"] for g in archive)
    example = read(COMPARISON / "transfer/formats.json")["example"]
    report["sources"]["transfer_example"] = index.scan([example])
    return report


def manifest():
    if not __debug__:
        raise RuntimeError("Enable assertions")
    tasks, _ = matrix(TASKS)
    assert tasks == ordered(tasks)
    check = read(HERE / "overlap.json")
    assert check["goals"]["sha256"] == digest(TASKS)
    assert all(x == 64 for x in check["goals"]["unique"].values())
    assert sum(r["rows"] for r in check["sources"].values()) == 376099 + 48 + 24 + 1
    assert not any(r["matches"] for r in check["sources"].values())
    assert not check["embedded"]["compact_substrings"]
    verify = read(HERE / "controls.json")
    assert verify == {"pass": 64, "wrongIntent": 64, "broken": 64, "declined": 64}
    pinned = [ROOT / x for x in SOURCES] + list((ROOT / "public").glob("*.js"))
    pinned.extend(
        HERE / file
        for file in (
            "PROTOCOL.ko.md",
            "study.py",
            "infer.py",
            "score.mjs",
            "summarize.py",
            "goals.json",
            "overlap.json",
            "controls.json",
        )
    )
    pinned.extend(
        SCALE / file
        for file in (
            "paired.py",
            "generate.py",
            "evaluate.py",
            "replay.mjs",
            "audit_fresh.py",
            "evidence/expanded.json",
            "cpu/228k-300000-403/report.json",
            "cpu/tune-natural-403/report.json",
            "cpu/weights.zip",
            "cpu/original.json",
            "cpu/228k-300000-403/int8.json",
            "cpu/tune-natural-403/int8.json",
        )
    )
    pinned.extend(
        COMPARISON / name
        for name in (
            "six/goals.json",
            "six/overlap.py",
            "transfer/goals.json",
            "transfer/formats.json",
        )
    )
    pinned.extend(
        SCALE.parent / "flow" / file
        for file in ("compare.mjs", "parity.py", "reading.json", "contrast.json")
    )
    return {
        "profiles": {name: list(shape) for name, shape in ARMS.items()},
        "seed": 403,
        "rows": 300000,
        "steps": 4688,
        "batch": 64,
        "files": {str(path.relative_to(ROOT)): digest(path) for path in sorted(pinned)},
    }


def verify_lock():
    lock = HERE / "lock.json"
    assert manifest() == read(lock)
    return digest(lock)


def oracle():
    from generate import flow

    rows, _ = matrix(TASKS)
    return [flow.record(r["unit"], r["op"], int(r["scope"] == "group")) for r in rows]


def audit_report(name, r):
    if name in ("228k", "natural403"):
        base = "228k-300000-403" if name == "228k" else "tune-natural-403"
        expected = read(SCALE / "cpu" / base / "report.json")
        for k, v in expected.items():
            if k not in ("train_seconds", "elapsed_seconds", "checkpoint_sha256"):
                assert r[k] == v, k
    assert r["device"] == "cpu" and r["mode"] == "train"
    assert r["seed"] == 403 and r["batch_size"] == 64
    assert r["validation"]["rows"] == 4096
    assert r["validation"]["exact_rate"] == r["validation"]["exact"] / 4096
    if name in ARMS:
        assert (r["width"], r["heads"], r["parameters"]) == ARMS[name]
        assert r["steps"] == 4688 and r["rows"] == r["rows_seen"] == 300000
        assert "parent_checkpoint_sha256" not in r
        hashes = read(SCALE / "evidence/expanded.json")
        assert r["files"] == {k: hashes[k + ".jsonl"] for k in ("train", "valid")}
        assert r["size"] == name
    return r["checkpoint_sha256"]


def raw_sha(raw):
    return hashlib.sha256(raw).hexdigest()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    g = p.add_mutually_exclusive_group()
    g.add_argument("--prepare", type=Path, nargs=2)
    g.add_argument("--oracle", action="store_true")
    g.add_argument("--overlap", action="store_true")
    g.add_argument("--lock", action="store_true")
    p.add_argument("--data", type=Path)
    p.add_argument("--extra", type=Path)
    a = p.parse_args()
    if a.prepare:
        save(TASKS, ordered([g for path in a.prepare for g in read(path)]))
        matrix(TASKS)
    elif a.oracle:
        print(json.dumps(oracle(), ensure_ascii=False))
    elif a.overlap:
        report = compare(a.data, a.extra)
        dest = HERE / "overlap.json"
        if dest.exists():
            assert read(dest) == report
        else:
            save(dest, report)
        print(
            "Goals checked against",
            sum(v["rows"] for v in report["sources"].values()),
            "rows",
        )
    else:
        if a.lock:
            save(HERE / "lock.json", manifest())
        print(verify_lock())
