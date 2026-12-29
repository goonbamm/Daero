"""Blind follow-up. Reuse the exact PCM scheduler, VM judge and six-gate definitions."""

import argparse
import gzip
import json
from pathlib import Path

from development import ROOT, existing
from splits import rows

# isort: split
from audit import cohort, info, novel
from common import BASE, HERE, read, sha, validate, verify
from live import Staged
from replay import ROUTES, Comparison, file_hash, run
from spec import forms

ORDER = ("staged", "previous", *ROUTES[1:])
PRIOR = HERE / "model"


class Matched(Comparison):
    def __init__(self, zipper, head):
        super().__init__(zipper, head)
        self.routes["previous"] = Staged(PRIOR)
        for mode in ("staged", "previous"):
            assert not self.routes[mode].decode


def excluded():
    seen = set(info(PRIOR / "hashes.json"))
    with gzip.open(HERE / "results/runs.jsonl.gz") as f:
        for line in f:
            seen.add(json.loads(line)["sha256"])
    assert len(seen) == 5276
    return seen


def references():
    return {
        **{
            "previous/" + str(f.relative_to(PRIOR)): file_hash(f)
            for f in [*sorted(PRIOR.rglob("*.npz")), PRIOR / "config.json"]
        },
        "original/direct.npz": file_hash(BASE / "model/direct.npz"),
    }


def assess(a):
    train, dev = rows()
    samples = (
        existing()
        + read(ROOT / "data/situations.jsonl")
        + read(ROOT / "data/implicit.jsonl")
        + dev
    )
    verify(samples)
    assert not any(novel(r["target"]) for r in train + dev if r["target"])
    head = a.head
    config = info(head / "config.json")
    assert config["lexicalSHA256"] == file_hash(head / "lexical.npz")
    assert 50000 <= config["parameters"] <= 300000
    digests = set(info(head / "hashes.json"))
    assert len(digests) == 5120
    older = excluded()
    assert len(older & digests) == 2864
    count = 0
    for base in [head, head / "extra"] if config.get("add") else [head]:
        card = info(base / "history.json")
        count += card["parameters"]
        assert card["sha256"] == file_hash(base / "weights.npz")
        assert card["train"] == len(train) and card["dev"] == len(dev)
    if config.get("guard"):
        guard = info(head / "guard.json")
        assert guard["sha256"] == config["guard"] == file_hash(head / "guard.npz")
        count += guard["parameters"]
    assert count == config["parameters"]
    out = {
        "train": cohort(train),
        "development": cohort(dev),
        "model": config["acoustic"],
        "headParameters": count,
        "trainDevPCMs": len(digests),
        "sharedTrainingPCMs": len(older & digests),
    }
    if a.manifest:
        test = read(a.manifest)
        validate(test)
        verify(samples + test)
        expected = [item for _, items in forms(1) for item in items]
        assert [
            {k: v for k, v in row.items() if k != "text"} for row in test
        ] == expected
        seen = {tuple(r["target"]) for r in train + dev if r["target"]}
        fresh = {tuple(r["target"]) for r in test if r["target"]} - seen
        assert len(fresh) == 24 and all(novel(k) for k in fresh)
        out.update(
            test=cohort(test),
            testSHA256=sha(a.manifest.read_bytes()),
            omittedFromBoth=len(fresh),
        )
    if a.results:
        assert a.manifest
        meta = info(a.results / "environment.json")
        assert meta["routes"] == list(ORDER)
        assert meta["artifacts"][a.manifest.name] == out["testSHA256"]
        assert meta["seed"] == config["seed"]
        for path in [*head.rglob("*.npz"), head / "config.json"]:
            assert meta["artifacts"][str(path.relative_to(head))] == file_hash(path)
        for key, digest in references().items():
            assert meta["artifacts"][key] == digest
        evidence = {}
        with gzip.open(a.results / "runs.jsonl.gz") as f:
            for line in f:
                trial = json.loads(line)
                key = trial["id"]
                assert key not in evidence
                digest = trial["sha256"]
                assert digest not in older and digest not in digests
                digests.add(digest)
                evidence[key] = digest
                for path in trial["runs"]:
                    if path["mode"] in ("staged", "previous", "direct"):
                        assert path["decode"] == 0
                        assert all(e["transcript"] is None for e in path["events"])
        assert set(evidence) == {r["id"] for r in test}
        out["distinctPCMIncludingTest"] = len(digests)
        out["distinctAcrossRounds"] = len(digests | older)
    print(json.dumps(out, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--head", type=Path, default=ROOT / "model")
    for opt in ["manifest", "results", "zipformer", "wav", "out"]:
        p.add_argument("--" + opt, type=Path)
    p.add_argument("--resume", action="store_true")
    a = p.parse_args()
    assess(a)
    if a.out:
        assert a.manifest and a.wav and a.zipformer and not a.results
        run(
            a, routes=ORDER, factory=Matched, artifacts=references(), exclude=excluded()
        )
