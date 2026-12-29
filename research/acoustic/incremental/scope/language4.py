"""Measure overlap with earlier corpora and redundancy within the open goals."""

import argparse
import json
from pathlib import Path
from statistics import median

from adjacent import CONTEXT, PRIOR, ROOT

# isort: split
from common import read
from language import analyze, lookup
from study import prior


def distribution(matches):
    values = [row["similarity"] for row in matches]
    return {
        "normalizedExact": sum(row["exact"] for row in matches),
        "medianNearest": median(values),
        "maximum": max(values),
        "atLeast075": sum(s >= 0.75 for s in values),
    }


def report(manifest, results):
    test = read(manifest)
    out = analyze(test, results)
    free = read(ROOT / "data/free.jsonl")
    pairs = read(ROOT / "data/pairs.jsonl")
    previous = read(PRIOR / "data/holdout.jsonl")
    for key, source in {
        "second": read(CONTEXT / "data/holdout.jsonl"),
        "secondOpen": read(CONTEXT / "data/free.jsonl"),
        "third": previous,
        "pairsFit": [p for p in pairs if p["split"] != "dev"],
        "pairsDev": [p for p in pairs if p["split"] == "dev"],
        "fourthOpen": free,
    }.items():
        search = lookup(source)
        hits = []
        for item in test:
            hit = search(item["text"])
            hits.append(hit)
            out["items"][item["id"]][key] = hit
        out["overlap"][key] = distribution(hits)
    history = prior() + previous + pairs
    before = lookup(history)
    repeated = {}
    for item in free:
        others = lookup([x for x in free if x["id"] != item["id"]])
        repeated[item["id"]] = {
            "earlier": before(item["text"]),
            "within": others(item["text"]),
        }
    out["open"] = {
        key: distribution([row[key] for row in repeated.values()])
        for key in ("earlier", "within")
    }
    out["openItems"] = repeated
    print(json.dumps(out, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("manifest", type=Path)
    p.add_argument("results", type=Path)
    a = p.parse_args()
    report(a.manifest, a.results)
