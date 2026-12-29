"""Open goals written before the authors learn about records or their assignments."""

import argparse
import gzip
import json
from pathlib import Path

from adjacent import PRIOR, ROOT

# isort: split
from agreement.consensus import HEAD, Consensus
from bench import trace
from common import read, save, sha, verify
from features import blocks, load
from replay import Comparison, file_hash
from scope.scope_model import Scope
from spec import forms
from study import prior
from trial4 import blocked


def seal(folder):
    notes = read(folder / "notes.jsonl")
    assert len(notes) == 36
    docs = []
    for writer in "abc":
        lines = (folder / f"free-{writer}.txt").read_text().splitlines()
        assert len(lines) == 12
        for text in lines:
            i = len(docs)
            target, reason = notes[i]["target"], notes[i]["reason"]
            assert (
                notes[i]["n"] == i + 1
                and reason.strip()
                and len(text.strip()) >= 5
                and len(text) <= 58
            )
            assert target is None or target in [
                r["target"] for _, part in forms(3) for r in part
            ]
            docs.append(
                {
                    "id": f"opend{writer}{i:03}",
                    "split": "free",
                    "voice": ("F5", "M5")[i % 2],
                    "seed": 1346000 + i,
                    "text": text,
                    "target": target,
                    "reason": reason,
                }
            )
    previous = (
        prior() + read(PRIOR / "data/holdout.jsonl") + read(ROOT / "data/pairs.jsonl")
    )
    verify(previous + docs)
    path = ROOT / "data/free.jsonl"
    if path.exists():
        assert read(path) == docs
    else:
        save(docs, path)


def replay(a):
    path = ROOT / "data/free.jsonl"
    docs = read(path)
    assert len(docs) == 36
    previous = (
        prior() + read(PRIOR / "data/holdout.jsonl") + read(ROOT / "data/pairs.jsonl")
    )
    verify(previous + docs + read(ROOT / "data/holdout.jsonl"))
    used = blocked()
    with gzip.open(a.main / "runs.jsonl.gz") as f:
        used.update(json.loads(row)["sha256"] for row in f)
    assert len(used) == 9068
    models = Comparison(a.zipformer, HEAD, ("staged", "direct"))
    cases = []
    try:
        models.routes["staged"] = Scope()
        models.routes["previous"] = Consensus()
        assert not hasattr(models.engine.encoder, "predictor")
        for doc in docs:
            audio = load(a.wav / (doc["id"] + ".wav"))
            digest = sha(audio)
            assert digest not in used
            used.add(digest)
            parts = list(blocks(audio))
            assert 1 <= len(parts) <= 175
            runs = [
                trace(models, mode, parts) for mode in ("staged", "previous", "direct")
            ]
            assert all(r["decode"] == 0 for r in runs)
            cases.append(
                {
                    "id": doc["id"],
                    "sha256": digest,
                    "stop": len(parts) * 80,
                    "duration": len(audio) / 32,
                    "runs": runs,
                }
            )
    finally:
        models.close()
    assert len(used) == 9104
    payload = {
        "manifest": file_hash(path),
        "head": file_hash(ROOT / "model/config.json"),
        "records": cases,
    }
    with (a.out / "free.json.gz").open("xb") as f:
        f.write(
            gzip.compress(
                json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode(),
                mtime=0,
            )
        )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for field in ("zipformer", "wav", "out", "seal", "main"):
        p.add_argument("--" + field, type=Path)
    a = p.parse_args()
    if a.seal:
        seal(a.seal)
    else:
        replay(a)
