"""Free-form scope audit. No assigned targets or task vocabulary given to writers."""

import argparse
import gzip
import json
from pathlib import Path

from development import ROOT, existing

# isort: split
from bench import trace
from common import HERE, read, save, sha, verify
from features import blocks, load
from live import Staged
from replay import Comparison, file_hash
from trial import excluded

ROUTES = ("staged", "previous", "direct")


def slot(i):
    return {
        "id": "free" + "abc"[i // 12] + f"{i:03}",
        "split": "free",
        "voice": ("F5", "M5")[i % 2],
        "seed": 992000 + i,
    }


def validate_free(items):
    assert len(items) == 36
    for i, r in enumerate(items):
        assert slot(i) == {k: r[k] for k in slot(i)}
        assert set(r) == {*slot(i), "text", "target", "reason"}
        assert r["reason"].strip() and 5 <= len(r["text"]) <= 58
    verify(
        existing()
        + [
            v
            for n in ("situations", "implicit", "dev", "holdout")
            for v in read(ROOT / "data" / (n + ".jsonl"))
        ]
        + items
    )


def seal(folder, path):
    notes = read(folder / "notes.jsonl")
    items = []
    for author in "abc":
        texts = (folder / f"free-{author}.txt").read_text().splitlines()
        assert len(texts) == 12
        for text in texts:
            i = len(items)
            note = notes[i]
            assert note["id"] == slot(i)["id"]
            items.append(
                {
                    **slot(i),
                    "text": text,
                    "target": note["target"],
                    "reason": note["reason"],
                }
            )
    assert len(notes) == len(items)
    validate_free(items)
    if path.exists():
        assert read(path) == items
    else:
        save(items, path)


def replay(a):
    items = read(a.manifest)
    validate_free(items)
    seen = excluded() | set(json.loads((a.head / "hashes.json").read_text()))
    with gzip.open(a.main / "runs.jsonl.gz") as f:
        for line in f:
            seen.add(json.loads(line)["sha256"])
    models = Comparison(a.zipformer, a.head, ("staged", "direct"))
    cases = []
    try:
        models.routes["previous"] = Staged(HERE / "model")
        assert not hasattr(models.engine.encoder, "predictor")
        for row in items:
            key = row["id"]
            raw = load(a.wav / (key + ".wav"))
            digest = sha(raw)
            assert digest not in seen
            seen.add(digest)
            packets = list(blocks(raw))
            assert 1 <= len(packets) <= 175
            results = [trace(models, mode, packets) for mode in ROUTES]
            cases.append(
                {
                    "id": key,
                    "sha256": digest,
                    "stop": len(packets) * 80,
                    "duration": len(raw) / 32,
                    "runs": results,
                }
            )
    finally:
        models.close()
    payload = {
        "manifest": file_hash(a.manifest),
        "head": file_hash(a.head / "config.json"),
        "records": cases,
    }
    a.out.mkdir(exist_ok=True, parents=True)
    with (a.out / "free.json.gz").open("xb") as f:
        f.write(
            gzip.compress(
                json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode(),
                mtime=0,
            )
        )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--manifest", type=Path, default=ROOT / "data/free.jsonl")
    p.add_argument("--seal", type=Path)
    p.add_argument("--head", type=Path, default=ROOT / "model")
    p.add_argument("--main", type=Path, default=ROOT / "results")
    for name in ("wav", "zipformer", "out"):
        p.add_argument("--" + name, type=Path)
    a = p.parse_args()
    if a.seal:
        seal(a.seal, a.manifest)
    elif a.out:
        replay(a)
    else:
        validate_free(read(a.manifest))
