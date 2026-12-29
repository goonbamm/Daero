"""Nearest character-trigram matches including the additional calibration cohort."""

import argparse
import json
from pathlib import Path
from statistics import median

from paths import CONTEXT

# isort: split
from common import read
from language import analyze, lookup


def report(manifest, results):
    items = read(manifest)
    out = analyze(items, results)
    for name in ("holdout", "free"):
        search = lookup(read(CONTEXT / "data" / (name + ".jsonl")))
        key = "prior-" + name
        nearest = []
        for item in items:
            hit = search(item["text"])
            assert not hit["exact"]
            nearest.append(hit["similarity"])
            out["items"][item["id"]][key] = hit
        out["overlap"][key] = {
            "normalizedExact": 0,
            "medianNearest": median(nearest),
            "maximum": max(nearest),
            "atLeast075": sum(s >= 0.75 for s in nearest),
        }
    print(json.dumps(out, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("manifest", type=Path)
    p.add_argument("results", type=Path)
    a = p.parse_args()
    report(a.manifest, a.results)
