"""Audit surface overlap, using sealed outcomes. No text is supplied to direct inference."""

import argparse
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path
from statistics import median

from development import ROOT
from splits import rows

# isort: split
from common import read
from details import stats


def normalize(text):
    return "".join(
        c for c in unicodedata.normalize("NFKC", text).lower() if c.isalnum()
    )


def grams(text):
    x = normalize(text)
    return {x[i : i + 3] for i in range(len(x) - 2)}


def lookup(items):
    index = defaultdict(list)
    sizes = {}
    exact = set()
    for row in items:
        text = row["text"]
        exact.add(normalize(text))
        symbols = grams(text)
        key = row["id"]
        sizes[key] = len(symbols)
        for symbol in symbols:
            index[symbol].append(key)

    def search(text):
        symbols = grams(text)
        counts = Counter(key for g in symbols for key in index.get(g, ()))
        score, nearest = max(
            ((n / (sizes[k] + len(symbols) - n), k) for k, n in counts.items()),
            default=(0, None),
        )
        return {
            "exact": normalize(text) in exact,
            "nearest": nearest,
            "similarity": round(score, 5),
        }

    return search


def properties(r):
    k = r["target"]
    raw = normalize(r["text"])
    return {
        "named": k is not None and k[0] in raw,
        "implicit": k is not None and k[0] not in raw,
        "noCanonicalName": not any(s in raw for s in ("무게", "시간", "점수", "금액")),
        "unitClue": bool(
            re.search(
                "킬로|그램|달러|유로|엔|원|(?:십|열|스무|스물|몇)(?:점|분|초)", raw
            )
        ),
    }


def analyze(test, results):
    train, dev = rows()
    checks = {
        "fit": lookup(train),
        "selection": lookup(dev),
        "retired": lookup(read(ROOT.parent / "data/holdout.jsonl")),
    }
    per_id = {}
    for row in test:
        per_id[row["id"]] = {
            **properties(row),
            **{name: search(row["text"]) for name, search in checks.items()},
        }
    modes = json.loads((results / "environment.json").read_text())["routes"]
    cases = read(results / "cases.jsonl")
    positives = [x for x in cases if x["split"] == "positive" and x["mode"] in modes]
    sections = {}
    for prop in ["named", "implicit", "noCanonicalName", "unitClue"]:
        sections[prop] = {
            m: stats([x for x in positives if x["mode"] == m and per_id[x["id"]][prop]])
            for m in modes
        }
    assert all(
        sections["named"][m]["n"] + sections["implicit"][m]["n"] == 120 for m in modes
    )
    overlap = {}
    for key in checks:
        s = [v[key]["similarity"] for v in per_id.values()]
        overlap[key] = {
            "normalizedExact": sum(v[key]["exact"] for v in per_id.values()),
            "medianNearest": median(s),
            "maximum": max(s),
            "atLeast075": sum(v >= 0.75 for v in s),
        }
    return {"groups": sections, "overlap": overlap, "items": per_id}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("test", type=Path)
    p.add_argument("results", type=Path)
    a = p.parse_args()
    print(json.dumps(analyze(read(a.test), a.results), ensure_ascii=False, indent=2))
