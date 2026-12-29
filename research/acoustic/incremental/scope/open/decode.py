"""Recover changes in a frozen ASR stream for the published synthetic prompts only."""

import argparse
import gzip
import hashlib
import json
import sys
from pathlib import Path

STUDY = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(STUDY.parents[1]))
from features import blocks, load
from zipstream import ZipStream


def decode(model_dir, wav):
    with gzip.open(STUDY / "results/free.json.gz") as f:
        archive = json.load(f)
    manifest = (STUDY / "data/free.jsonl").read_bytes()
    assert hashlib.sha256(manifest).hexdigest() == archive["manifest"]
    goals = list(map(json.loads, manifest.splitlines()))
    assert len(goals) == 36
    engine = ZipStream(model_dir, decode=True)
    result = []
    for item, saved in zip(goals, archive["records"], strict=True):
        assert saved["id"] == item["id"] and item["target"] is None
        pcm = load(wav / (item["id"] + ".wav"))
        assert saved["sha256"] == hashlib.sha256(pcm).hexdigest()
        assert saved["duration"] == len(pcm) / 32
        st = engine.stream()
        updates = []
        for n, part in enumerate(blocks(pcm), 1):
            if (
                len(st.accept(part))
                and st.text
                and (not updates or st.text != updates[-1][1])
            ):
                updates.append([n * 80, st.text])
        assert n * 80 == saved["stop"]
        st.finish()
        result.append(
            {
                "id": item["id"],
                "sha256": saved["sha256"],
                "updates": updates,
                "last": st.text,
            }
        )
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("zipformer", type=Path)
    p.add_argument("wav", type=Path)
    a = p.parse_args()
    print(json.dumps(decode(a.zipformer, a.wav), ensure_ascii=False, indent=2))
