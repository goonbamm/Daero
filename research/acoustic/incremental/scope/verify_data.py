"""Check the new training pairs against all prior decodable audio and texts."""

import argparse
import gzip
import json
from collections import Counter
from pathlib import Path

import numpy as np
from adjacent import PRIOR, ROOT

# isort: split
from common import read, sha, verify
from features import load
from pairs import make
from study import blocked, prior


def history():
    existing = blocked()
    with gzip.open(PRIOR / "results/runs.jsonl.gz") as f:
        existing.update(json.loads(line)["sha256"] for line in f)
    assert len(existing) == 7928
    return existing


def audit(a):
    path = ROOT / "data/pairs.jsonl"
    records = read(path)
    assert records == make()
    earlier = prior() + read(PRIOR / "data/holdout.jsonl")
    verify(earlier + records)
    training = [r for r in records if r["split"] != "dev"]
    probe = [r for r in records if r["split"] == "dev"]
    verify(training, True)
    seen = history()
    manifest = {}
    lengths = Counter()
    for row in records:
        key = row["id"]
        data = load(a.work / "wav" / (key + ".wav"))
        digest = sha(data)
        with np.load(a.work / "cache" / (key + ".npz"), allow_pickle=False) as saved:
            assert str(saved["sha256"]) == digest
            assert int(saved["samples"]) == len(data) // 2
        assert digest not in seen and key not in manifest
        seen.add(digest)
        manifest[key] = digest
        lengths[row["split"]] += len(data) // 2
    assert len(seen) == 8888
    return {
        "earlierPCM": 7928,
        "earlierTexts": len(earlier),
        "manifest": sha(path.read_bytes()),
        "newPCM": len(manifest),
        "totalDistinctPCM": len(seen),
        "training": len(training),
        "development": len(probe),
        "trainVoices": dict(Counter(r["voice"] for r in training)),
        "devVoices": dict(Counter(r["voice"] for r in probe)),
        "audioSeconds": {k: round(v / 16000, 3) for k, v in lengths.items()},
        "pcm": manifest,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("work", type=Path)
    print(json.dumps(audit(p.parse_args()), indent=2))
