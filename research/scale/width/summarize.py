"""Verify stored predictions, model and data identities, and paired counts offline."""

import argparse
import gzip
import json
import math
from collections import Counter
from itertools import combinations
from pathlib import Path
from zipfile import ZipFile

import study as s

from paired import checked  # isort: skip


def totals(rows):
    stats = Counter(r["result"] for r in rows)
    assert set(stats) <= {"pass", "intent", "declined", "execution"}
    return {k: stats[k] for k in ("pass", "intent", "execution", "declined")}


def paired(a, b):
    before = {row["id"] for row in a if row["result"] == "pass"}
    after = {row["id"] for row in b if row["result"] == "pass"}
    return {
        "gained": sorted(after - before),
        "lost": sorted(before - after),
        "both": sorted(before & after),
        "neither": len(a) - len(before | after),
    }


def training(name, folder):
    root = folder / name if name in ("2m", "10m") else s.SCALE / "cpu/228k-300000-403"
    report = s.read(root / "report.json")
    checkpoint = s.audit_report(name, report)
    assert 0 < report["train_seconds"] <= report["elapsed_seconds"] < math.inf
    assert report["first_update"]["max_abs_delta"] > 0
    assert math.isfinite(report["mean_loss"])
    trajectory = [
        json.loads(line) for line in (root / "training.jsonl").read_bytes().splitlines()
    ]
    assert trajectory.pop() == report
    assert [t["step"] for t in trajectory] == [1, *range(250, 4688, 250), 4688]
    assert all(
        math.isfinite(t["loss"]) and t["rows_seen"] == min(t["step"] * 64, 300000)
        for t in trajectory
    )
    assert abs(trajectory[-1]["seconds"] - report["train_seconds"]) < 1
    development = {}
    for mode in ("float", "int8"):
        f = root / (mode + ".json")
        if not f.exists():
            continue
        row = s.read(f)
        assert row["model"]["checkpoint_sha256"] == checkpoint
        assert row["weights"] == {"float": "fp32", "int8": "int8-dequantized"}[mode]
        checked(row)
        development[mode] = row["summary"]
    return {
        "report": s.digest(root / "report.json"),
        "checkpoint": checkpoint,
        "parameters": report["parameters"],
        "seconds": report["train_seconds"],
        "structuralExact": report["validation"]["exact"],
        "development": development,
    }


def weights(name, folder, training_results):
    if name == "published":
        raw = (s.ROOT / "public/flow-weights.js").read_bytes()
        assert (
            s.raw_sha(raw)
            == s.read(s.SCALE / "cpu/original.json")["model"]["published_sha256"]
        )
        return s.raw_sha(raw)
    if name in ("228k", "natural403"):
        key = "228k-300000-403" if name == "228k" else "tune-natural-403"
        with ZipFile(s.SCALE / "cpu/weights.zip") as archive:
            raw = archive.read(f"js-{key}/candidate.js")
        assert (
            s.raw_sha(raw)
            == s.read(s.SCALE / "cpu" / key / "int8.json")["browser_weights_sha256"]
        )
        return s.raw_sha(raw)
    f = folder / "weights" / (name + ".json.gz")
    meta = s.read(folder / name / "packed.json")
    assert (
        meta["checkpoint"] == training_results[name]["checkpoint"]
        and meta["model"] == name
    )
    assert meta["gzip"] == s.digest(f) and meta["bytes"] == f.stat().st_size
    raw = gzip.decompress(f.read_bytes())
    assert meta["json"] == s.raw_sha(raw)
    value = json.loads(raw)
    assert value["step"] == 4688
    assert sum(math.prod(w[0]) for w in value["weights"].values()) == s.ARMS[name][2]
    return meta["json"]


def expected(g):
    def aggregate(vals):
        if g["op"] == "mean":
            return sum(vals) / len(vals)
        return {"sum": sum, "min": min, "max": max}[g["op"]](vals)

    results = []
    for t in (4, 8):
        values = [10, 6, 14, 12, 2, 3, 25, 22][:t]
        if g["scope"] == "all":
            results.append(aggregate(values))
        else:
            results.append(
                [[label, aggregate(values[i::2])] for i, label in enumerate("가나")]
            )
    return results


def summarize(folder):
    lock = s.verify_lock()
    goals = s.read(s.TASKS)
    trained = {
        name: training(name, folder)
        for name in s.ARMS
        if name == "228k" or (folder / name / "report.json").exists()
    }
    predictions = {}
    results = {}
    for name in s.MODELS:
        path = folder / "predictions" / (name + ".json.gz")
        if not path.exists():
            assert name in ("2m", "10m")
            results[name] = None
            continue
        w = weights(name, folder, trained)
        row = json.loads(gzip.decompress(path.read_bytes()))
        assert row["model"] == name and row["weights"] == w and row["lock"] == lock
        assert row["parameters"] == s.ARMS[name if name in s.ARMS else "228k"][2]
        rows = row["rows"]
        assert totals(rows) == row["counts"]
        for item, g in zip(rows, goals, strict=True):
            assert item["id"] == g["id"]
            assert (item["prediction"] is None) == (item["result"] == "declined")
            if item["result"] == "pass":
                assert item["got"] == [g["unit"], g["op"], g["scope"]]
                assert item["readings"] == expected(g)
        predictions[name] = rows
        tables = {}
        for k in ("op", "scope", "unit"):
            tables[k] = {
                v: totals([r for g, r in zip(goals, rows, strict=True) if g[k] == v])
                for v in dict.fromkeys(g[k] for g in goals)
            }
        results[name] = {
            "sha256": s.digest(path),
            "weights": w,
            "counts": row["counts"],
            "groups": tables,
        }
    return {
        "lock": lock,
        "training": trained,
        "models": results,
        "comparisons": [
            {"before": a, "after": b, **paired(predictions[a], predictions[b])}
            for a, b in combinations(predictions, 2)
        ],
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=s.HERE)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    current = summarize(args.folder)
    if args.check:
        assert current == s.read(args.folder / "summary.json")
        print(
            "All reported widths, development counts, and two-stage answers verified."
        )
    else:
        print(json.dumps(current, ensure_ascii=False, indent=2, allow_nan=False))
