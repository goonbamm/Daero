"""Freeze a separate third trial. The previous trial is a disclosed development set."""

import argparse
import gzip
import json
from pathlib import Path

from paths import CONTEXT, HERE

# isort: split
from audit import cohort, info, novel
from common import BASE, read, sha, validate, verify
from consensus import HEAD, Consensus
from development import existing
from replay import Comparison, file_hash, run
from spec import forms
from splits import rows
from trial import ORDER, excluded


class Matched(Comparison):
    def __init__(self, zipper, head):
        assert head == HEAD
        super().__init__(zipper, head)
        self.routes["previous"] = self.routes["staged"]
        self.routes["staged"] = Consensus()


def prior():
    records = existing() + [
        r
        for name in ("situations", "implicit", "dev", "holdout", "free")
        for r in read(CONTEXT / "data" / (name + ".jsonl"))
    ]
    verify(records)
    return records


def blocked():
    seen = excluded() | set(info(HEAD / "hashes.json"))
    with gzip.open(CONTEXT / "results/runs.jsonl.gz") as f:
        seen.update(json.loads(row)["sha256"] for row in f)
    with gzip.open(CONTEXT / "results/free.json.gz") as f:
        seen.update(record["sha256"] for record in json.load(f)["records"])
    assert len(seen) == 7748
    return seen


def references():
    return {
        str(path.relative_to(BASE)): file_hash(path)
        for path in [
            BASE / "model/direct.npz",
            BASE / "zipstream.py",
            HERE / "policy.json",
            HERE / "consensus.py",
            HERE.parent / "judge.mjs",
            HERE.parent / "replay.py",
            CONTEXT / "data/holdout.jsonl",
        ]
    }


def assess(args):
    train, dev = rows()
    historical = prior()
    older = blocked()
    config = info(HEAD / "config.json")
    assert config["parameters"] == 267312 and len(train) == 4976
    assert config["lexicalSHA256"] == file_hash(HEAD / "lexical.npz")
    total = 0
    for group in (HEAD, HEAD / "extra"):
        card = info(group / "history.json")
        assert file_hash(group / "weights.npz") == card["sha256"]
        total += card["parameters"]
    assert total == config["parameters"]
    report = {
        "train": cohort(train),
        "originalDevelopment": cohort(dev),
        "additionalDevelopment": cohort(read(CONTEXT / "data/holdout.jsonl")),
        "readSpeechDevelopment": 64,
        "headParameters": total,
        "trainedInThisStudy": 0,
        "policy": info(HERE / "policy.json"),
        "distinctOlderPCM": len(older),
        "priorTexts": len(historical),
    }
    assert len({tuple(r["target"]) for r in train if r["target"]}) == 96
    assert all(not novel(r["target"]) for r in train + dev if r["target"])
    if args.manifest:
        test = read(args.manifest)
        validate(test)
        verify(historical + test)
        assert [{k: v for k, v in r.items() if k != "text"} for r in test] == [
            r for _, part in forms(2) for r in part
        ]
        assert all(0 < len(r["text"]) <= 65 and r["text"].strip() for r in test)
        report.update(
            test=cohort(test),
            testSHA256=sha(args.manifest.read_bytes()),
            omittedFromWeightTraining=24,
            omittedFromPolicySelection=0,
        )
    if args.results:
        assert args.manifest
        meta = info(args.results / "environment.json")
        assert meta["routes"] == list(ORDER)
        assert meta["seed"] == config["seed"]
        required = {
            **references(),
            **{
                str(p.relative_to(HEAD)): file_hash(p)
                for p in [*HEAD.rglob("*.npz"), HEAD / "config.json"]
            },
            args.manifest.name: report["testSHA256"],
        }
        assert all(meta["artifacts"][k] == v for k, v in required.items())
        ids = set()
        with gzip.open(args.results / "runs.jsonl.gz") as f:
            for r in map(json.loads, f):
                assert r["id"] not in ids and r["sha256"] not in older
                ids.add(r["id"])
                older.add(r["sha256"])
                for path in r["runs"]:
                    if path["mode"] in ("staged", "previous", "direct"):
                        assert path["decode"] == 0
                        assert all(e["transcript"] is None for e in path["events"])
        assert ids == {r["id"] for r in test}
        report["distinctAcrossRounds"] = len(older)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for opt in ["manifest", "results", "zipformer", "wav", "out"]:
        p.add_argument("--" + opt, type=Path)
    p.add_argument("--resume", action="store_true")
    a = p.parse_args()
    a.head = HEAD
    assess(a)
    if a.out:
        assert a.manifest and a.zipformer and a.wav and not a.results
        run(a, routes=ORDER, factory=Matched, artifacts=references(), exclude=blocked())
