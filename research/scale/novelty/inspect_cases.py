"""Check the training overlap of the final record trial. No predictor is invoked."""

import argparse
import hashlib
import itertools
import json
import re
import subprocess
import sys
import tempfile
import unicodedata
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCALE = HERE.parent
sys.path.insert(0, str(SCALE / "local"))
import report
from report import s

import examples

TRIAL = s.HERE
ARMS = s.ARMS
ARCHIVE = HERE / "matches.json"
AXES = ["structure", "logic", "vmStructure", "vmLogic", "minimal"]


def compact(text):
    # Same alphabet and decimal placeholder as local/positions.js.
    text = unicodedata.normalize("NFC", text).lower()
    text = re.sub(r"[0-9]+(?:\.[0-9]+)?", "#", text)
    return re.sub("[^가-힣a-z#]", "", text)


def grams(text):
    t = compact(text)
    return {t[i : i + 3] for i in range(len(t) - 2)}


def lexical(goals, sentences):
    # Use all released full-text examples, including negative examples.
    # Count an intersecting trigram once. Keep the earliest tied row.
    needles = {tag: grams(g["text"]) for tag, g in goals.items()}
    assert all(needles.values())
    index = {}
    for tag, parts in needles.items():
        for p in parts:
            index.setdefault(p, []).append(tag)
    best = {tag: (0, 1, 0) for tag in goals}
    for n, text in enumerate(sentences, 1):
        parts = grams(text)
        hits = Counter(tag for p in parts for tag in index.get(p, ()))
        for tag, overlap in hits.items():
            union = len(needles[tag]) + len(parts) - overlap
            a, b, _ = best[tag]
            if overlap * b > a * union:
                best[tag] = (overlap, union, n)
    return best


def cue_exposure(goals, marked):
    # Count literal occurrences without assigning any causal importance.
    cues = {
        k: {compact(re.search(r"\[([^\]]+)]", x)[1]) for x in items}
        for k, items in marked.items()
    }
    whole = {compact(x) for items in marked.values() for x in items}
    assert len(whole) == 336 and "" not in whole
    out = {}
    for tag, g in goals.items():
        t = compact(g["text"])
        out[tag] = {
            "whole": sorted(x for x in whole if x in t),
            "metricCues": {
                k: sorted(x for x in cues[k] if x in t) for k in g["metrics"]
            },
        }
    return out


def training(stream):
    """Replay the public generator, verifying both text and partial-label hashes."""
    records = itertools.chain(
        examples.data.training("teacher", 20480, 403), examples.augment(12288, 803)
    )
    labels, counts = [], Counter()
    h = hashlib.sha256()
    for text, nodes in records:
        h.update((json.dumps(text, ensure_ascii=False) + "\n").encode())
        fields = examples.supervision(nodes)
        counts.update(fields.keys())
        labels.append([text, fields])
        print(json.dumps(nodes, separators=(",", ":"), ensure_ascii=False), file=stream)
    assert len(labels) == 32768
    data = {
        "released": labels,
        "fragments": examples.phrases(),
        "labels": examples.TARGETS,
        "source": {
            "texts": h.hexdigest(),
            "rows": len(labels),
            "supervision": dict(counts),
        },
    }
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
    info = s.read(TRIAL / "model/training.json")
    assert hashlib.sha256(raw.encode()).hexdigest() == info["inputs"]
    assert info["inputs"] == s.read(s.FACTORS / "model/training.json")["inputs"]
    assert s.digest(TRIAL / "local-phrases.json") == info["phrases"]
    return [x for x, _ in labels]


def inspect(goals, data):
    references = s.prior.previous.oracle(list(goals.values()))
    items = []
    for row in references:
        tag = row["id"]
        goal = goals[tag]
        items.append(
            {"id": tag, "nodes": row["nodes"], "goal": goal, "reference": True}
        )
        for arm in ARMS:
            r = data[arm][tag]
            if r["score"]["verdict"] != "pass":
                continue
            app = r["prediction"]
            items.append(
                {
                    "id": tag + "/" + arm,
                    "nodes": app["nodes"],
                    "source": app["source"],
                    "goal": goal,
                }
            )
    with tempfile.TemporaryFile(mode="w+", encoding="utf-8") as f:
        print(json.dumps(items, ensure_ascii=False), file=f)
        sentences = training(f)
        f.seek(0)
        result = subprocess.run(
            ["node", HERE / "measure.mjs"], stdin=f, stdout=subprocess.PIPE, check=True
        )
    rows = json.loads(result.stdout)["predictions"]
    assert len(rows) == len(items) == 64 + 68
    return {r["id"]: r for r in rows}, sentences


def axes(row):
    counts = [row[k + "Matches"] for k in AXES]
    assert all(type(n) is int and n >= 0 for n in counts)
    assert row["minimalNovel"] == (counts[-1] == 0)
    assert row["novel"] == (not any(counts[:4]))
    return counts


def summarize(goals, data, rows, neighbors, cues):
    signatures = sorted({r["minimalSignature"] for r in rows.values()})
    labels = {x: f"S{i:02}" for i, x in enumerate(signatures, 1)}
    out = {}
    for tag, g in goals.items():
        ref = rows[tag]
        overlap, union, row = neighbors[tag]
        assert 0 < overlap < union and row > 0
        held = {"ge": ["W2"], "gt": ["W4"], None: []}[g["condition"]]
        assert ref["pairs"] == held
        passes = {}
        for arm in ARMS:
            if data[arm][tag]["score"]["verdict"] == "pass":
                candidate = rows[tag + "/" + arm]
                assert candidate["pairs"] == held
                passes[arm] = {
                    "type": labels[candidate["minimalSignature"]],
                    "matches": axes(candidate),
                }
        out[tag] = {
            "type": labels[ref["minimalSignature"]],
            "matches": axes(ref),
            "pair": held,
            "passes": passes,
            "nearest": {"row": row, "intersection": overlap, "union": union},
            **cues[tag],
        }
    return {
        "source": s.digest(report.TRIALS),
        "axes": AXES,
        "signatures": dict(zip(labels.values(), signatures, strict=True)),
        "cases": out,
    }


def build():
    if not __debug__:
        raise ValueError("Enable Python assertions")
    tasks, data, _ = report.attempts()
    assert s.digest(report.TRIALS) == s.read(report.SUMMARY)["sha256"]
    goals = {k: g for k, g in tasks.items() if not g.get("external")}
    cases, sentences = inspect(goals, data)
    neighbors = lexical(goals, sentences)
    cues = cue_exposure(goals, s.read(TRIAL / "local-phrases.json"))
    return summarize(goals, data, cases, neighbors, cues)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = build()
    if args.check:
        assert result == s.read(ARCHIVE)
        print("Rechecked 64 targets and 68 saved passes against 32,768 training rows.")
    else:
        print(json.dumps(result, ensure_ascii=False, indent=2))
