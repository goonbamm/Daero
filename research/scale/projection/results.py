"""Exact paired counts from first attempts for the recording projection study."""

import argparse
import gzip
import hashlib
import json
import math
from collections import Counter
from datetime import datetime
from itertools import chain
from pathlib import Path
from statistics import median

import design as s

FOLDER = s.HERE / "results"
VERDICTS = ("pass", "wrong", "declined")
REASONS = (
    "action",
    "fields",
    "unit",
    "metric",
    "scope",
    "condition",
    "threshold",
    "execution",
    "numeric",
)


def times(samples):
    assert all(type(t) is int and t > 0 for t in samples)
    return {
        "n": len(samples),
        "p50Ms": median(samples) / 1e6,
        "p95Ms": sorted(samples)[math.ceil(0.95 * len(samples)) - 1] / 1e6,
    }


def summarize(rows, ids):
    part = [rows[x] for x in ids]
    count = Counter(r["score"]["verdict"] for r in part)
    assert sum(count[k] for k in VERDICTS) == len(ids)
    reason = Counter(
        row["score"]["reason"] for row in part if row["score"]["verdict"] == "wrong"
    )
    durations = [x["ns"] for x in part if x["ns"] is not None]
    return {
        "n": len(ids),
        "verdicts": {k: count[k] for k in VERDICTS},
        "wrongByReason": dict(sorted(reason.items())),
        "times": times(durations) if durations else None,
    }


def mcnemar(w, l):
    n = w + l
    return min(1, 2 * sum(math.comb(n, i) for i in range(min(w, l) + 1)) / (2**n))


def paired(data, ids):
    changes = {k: {j: [] for j in VERDICTS} for k in VERDICTS}

    def result(r):
        return r["score"]["verdict"]

    for tag in ids:
        x, y = [data[a][tag] for a in s.ARMS]
        changes[result(x)][result(y)].append(tag)
    win = list(chain(changes["declined"]["pass"], changes["wrong"]["pass"]))
    loss = list(chain(changes["pass"]["declined"], changes["pass"]["wrong"]))
    return {
        "transition": changes,
        "win": win,
        "loss": loss,
        "gain": len(win) - len(loss),
        "exactP": mcnemar(len(win), len(loss)),
    }


def classify(g, row, live):
    ns = row["ns"]
    assert (live and type(ns) is int and ns > 0) or (not live and ns is None)
    pred = row["prediction"]
    score = row["score"]
    v = score["verdict"]
    assert v in VERDICTS
    if pred is None:
        assert score == {"verdict": "declined", "reason": "declined"}
        return
    assert (
        pred["source"] and len(pred["nodes"]) == 16 and 0.65 <= pred["confidence"] <= 1
    )
    assert pred["rank"] in range(1, 5)
    assert v != "declined"
    if v == "pass":
        assert score == {"verdict": "pass", "reason": "pass", "readings": s.expected(g)}
    else:
        assert score["reason"] in REASONS
        if score["reason"] == "numeric":
            assert score["readings"] != s.expected(g)


def one(folder, name, lock):
    live = name == "published"
    path = folder / (name + ".jsonl")
    history = [json.loads(line) for line in path.read_bytes().splitlines()]
    header = history.pop(0)
    end = history.pop()
    assert header["lock"] == lock and header["model"] == name
    assert header["weights"] == s.weight_hash(name)
    assert header["timed"] == live and not header["development"]
    assert header["unit"] == ("ns" if live else None)
    assert end["event"] == "end" and end["count"] == len(history) == 128
    assert datetime.fromisoformat(header["started"]) <= datetime.fromisoformat(
        end["finished"]
    )
    goals = s.load()
    order = s.pairing(goals)
    expected = [
        (tag, a)
        for tag, first in order
        for a in (s.ARMS if first == s.ARMS[0] else s.ARMS[::-1])
    ]
    assert expected == [(r["id"], r["arm"]) for r in history]
    assert Counter(a for _, a in order) == {"original": 32, "projected": 32}
    if live:
        assert header["scores"] is None
    else:
        raw = gzip.decompress((folder / (name + ".json.gz")).read_bytes())
        assert hashlib.sha256(raw).hexdigest() == header["scores"]
        value = json.loads(raw)
        assert value["weights"] == header["weights"]
        assert [r["text"] for r in value["cases"]] == [g["text"] for g in goals]
    data = {a: {r["id"]: r for r in history if r["arm"] == a} for a in s.ARMS}
    for g in goals:
        x, y = [data[a][g["id"]] for a in s.ARMS]
        for row in (x, y):
            classify(g, row, live)
        if x["prediction"] != y["prediction"]:
            for trial in (x, y):
                if trial["prediction"] is not None:
                    assert trial["prediction"]["nodes"][15]["op"] == "insert"
            if x["prediction"] is not None and y["prediction"] is not None:
                assert x["prediction"]["confidence"] == y["prediction"]["confidence"]
    ids = [g["id"] for g in goals]

    def for_ids(subset):
        return {a: summarize(data[a], subset) for a in s.ARMS}

    subgroups = {
        name: for_ids([g["id"] for g in goals if s.kind(g) == name])
        for name in ("single", "double", "held")
    }
    for name2 in ("ge", "gt"):
        subgroups[name2] = for_ids([g["id"] for g in goals if g["condition"] == name2])
    for name2 in ("all", "group"):
        subgroups[name2] = for_ids([g["id"] for g in goals if g["scope"] == name2])
    for author in s.BLOCKS:
        subgroups[author] = for_ids([k for k in ids if k.startswith(author)])
    for a in s.ARMS:
        subgroups[a + "First"] = for_ids([tag for tag, first in order if first == a])
    summary = for_ids(ids)
    pair = paired(data, ids)
    result = {
        "sha256": s.digest(path),
        "environment": header["environment"],
        "summary": summary,
        "paired": pair,
        "groups": subgroups,
        "eligibility": None,
    }
    if live:
        x, y = summary["original"], summary["projected"]
        criteria = {
            "atLeastFourMore": pair["gain"] >= 4,
            "noLostPass": not pair["loss"],
            "noExtraWrong": y["verdicts"]["wrong"] <= x["verdicts"]["wrong"],
            "p50Budget": y["times"]["p50Ms"] <= x["times"]["p50Ms"] + 1,
            "p95Budget": y["times"]["p95Ms"] <= x["times"]["p95Ms"] + 5,
        }
        result["eligibility"] = {**criteria, "met": all(criteria.values())}
    return result


def build(folder):
    lock = s.verify()
    reports = {name: one(folder, name, lock) for name in s.MODELS}
    return {"lock": lock, "models": reports}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=FOLDER)
    p.add_argument("--check", action="store_true")
    a = p.parse_args()
    stats = build(a.folder)
    if a.check:
        assert s.read(a.folder / "summary.json") == stats
        print(
            "Verified 384 recording decisions, paired counts and stored timing distributions."
        )
    else:
        print(json.dumps(stats, ensure_ascii=False, indent=2, allow_nan=False))
