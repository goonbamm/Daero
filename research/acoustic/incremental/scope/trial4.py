"""Freeze the fourth new-phrasing comparison and audit every source of reuse."""

import argparse
import gzip
import json
from pathlib import Path

from adjacent import PRIOR, ROOT

# isort: split
from agreement.consensus import HEAD, Consensus
from audit import cohort, info, novel
from common import BASE, read, sha, validate, verify
from replay import Comparison, file_hash, run
from scope.scope_model import Scope
from spec import forms
from splits import rows
from study import prior, references
from trial import ORDER
from verify_data import history


class SameSignal(Comparison):
    def __init__(self, zipper, head):
        assert head == HEAD
        super().__init__(zipper, head)
        self.routes["previous"] = Consensus()
        self.routes["staged"] = Scope()


def blocked():
    old = history()
    new = info(ROOT / "results/pair-audit.json")["pcm"]
    assert len(set(new.values())) == len(new) == 960 and not old.intersection(
        new.values()
    )
    old.update(new.values())
    return old


def chain():
    return {
        **references(),
        **{
            str(p.relative_to(BASE)): file_hash(p)
            for p in [
                ROOT / "model/config.json",
                ROOT / "model/scope.npz",
                ROOT / "scope_model.py",
                ROOT / "local.py",
                ROOT / "trial4.py",
                ROOT / "data/pairs.jsonl",
                ROOT / "data/free.jsonl",
                ROOT / "results/pair-audit.json",
                ROOT / "results/marked-history.json",
                PRIOR / "data/holdout.jsonl",
                ROOT.parent / "policy.py",
                ROOT.parent / "live.py",
                ROOT.parent / "increment.py",
                ROOT.parent / "report.mjs",
                ROOT.parent / "context/open_report.mjs",
                ROOT / "unassigned.py",
                ROOT / "control.py",
                ROOT.parent / "negatives.py",
                BASE / "grade.mjs",
                BASE / "runtime.mjs",
                BASE / "bench.py",
            ]
        },
    }


def audit(a):
    baseline, dev = rows()
    extra = read(ROOT / "data/pairs.jsonl")
    fitting = [r for r in extra if r["split"] != "dev"]
    validation = [r for r in extra if r["split"] == "dev"]
    older = prior() + read(PRIOR / "data/holdout.jsonl") + extra
    verify(older)
    verify(baseline + fitting, True)
    assert len(fitting) == 768 and len(validation) == 192
    assert not any(novel(r["target"]) for r in baseline + dev + extra if r["target"])
    assert (
        sha((ROOT / "data/pairs.jsonl").read_bytes())
        == info(ROOT / "results/pair-audit.json")["manifest"]
    )
    known = blocked()
    assert len(known) == 8888
    shared = info(HEAD / "config.json")
    config = info(ROOT / "model/config.json")
    assert shared["lexicalSHA256"] == file_hash(HEAD / "lexical.npz")
    total = 0
    for folder in (HEAD, HEAD / "extra"):
        card = info(folder / "history.json")
        assert card["sha256"] == file_hash(folder / "weights.npz")
        total += card["parameters"]
    assert total == shared["parameters"] == config["shared"] == 267312
    mark = info(ROOT / "results/marked-history.json")
    assert config["sha256"] == mark["sha256"] == file_hash(ROOT / "model/scope.npz")
    assert config["parameters"] == mark["parameters"] == 29005
    assert config["total"] == total + mark["parameters"] == 296317
    report = {
        "sharedTraining": cohort(baseline),
        "additionalTraining": cohort(fitting),
        "detectorTrainingCount": mark["trainingRequests"],
        "originalDev": cohort(dev),
        "pairDev": cohort(validation),
        "previousSyntheticHoldoutsUsedForCalibration": 360,
        "previousReadControlsUsedForCalibration": 128,
        "uniqueHistoricalTexts": len(older),
        "priorPCM": len(known),
        "settings": config,
    }
    if a.manifest:
        test = read(a.manifest)
        validate(test)
        free = read(ROOT / "data/free.jsonl")
        assert len(free) == 36
        verify(older + free + test)
        assert [{k: v for k, v in r.items() if k != "text"} for r in test] == [
            r for _, portion in forms(3) for r in portion
        ]
        assert all(0 < len(r["text"]) <= 65 and r["text"].strip() for r in test)
        report.update(
            test=cohort(test),
            testSHA256=sha(a.manifest.read_bytes()),
            unseenDuringWeightFitting=24,
            unseenDuringPolicySelection=0,
        )
    if a.results:
        assert a.manifest
        meta = info(a.results / "environment.json")
        assert meta["routes"] == list(ORDER) and meta["seed"] == shared["seed"]
        needed = {
            **chain(),
            **{
                str(p.relative_to(HEAD)): file_hash(p)
                for p in [*HEAD.rglob("*.npz"), HEAD / "config.json"]
            },
            a.manifest.name: report["testSHA256"],
        }
        assert all(meta["artifacts"][k] == v for k, v in needed.items())
        ids = set()
        with gzip.open(a.results / "runs.jsonl.gz") as f:
            for r in map(json.loads, f):
                assert r["id"] not in ids and r["sha256"] not in known
                ids.add(r["id"])
                known.add(r["sha256"])
                assert sorted(v["mode"] for v in r["runs"]) == sorted(
                    [*ORDER, "clean-text"]
                )
                for v in r["runs"]:
                    if v["mode"] in ("staged", "previous", "direct"):
                        assert v["decode"] == 0 and all(
                            e["transcript"] is None for e in v["events"]
                        )
        assert ids == {r["id"] for r in test}
        report["distinctPCM"] = len(known)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for opt in ("manifest", "results", "zipformer", "wav", "out"):
        p.add_argument("--" + opt, type=Path)
    p.add_argument("--resume", action="store_true")
    a = p.parse_args()
    a.head = HEAD
    audit(a)
    if a.out:
        assert a.manifest and a.zipformer and a.wav and not a.results
        run(a, routes=ORDER, factory=SameSignal, artifacts=chain(), exclude=blocked())
