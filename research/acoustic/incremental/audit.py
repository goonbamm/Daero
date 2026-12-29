"""Audit the split and the artifact chain. Standard library only. No training or inference."""

import argparse
import gzip
import json
from collections import Counter
from pathlib import Path

from common import (
    DATA,
    HERE,
    kept,
    keys,
    normal,
    old_prompts,
    read,
    sha,
    validate,
    verify,
)
from spec import forms


def novel(target):
    _, team, op, test, _ = target
    return (team and op == "high" and test != "none") or (
        not team and op == "mean" and test == "gt"
    )


def cohort(rows):
    good = [r for r in rows if r["target"]]
    out = [r for r in rows if r["target"] is None]
    return {
        "n": len(rows),
        "supported": len(good),
        "outside": len(out),
        "meanChars": [
            round(sum(len(normal(r["text"])) for r in part) / len(part), 3)
            for part in (good, out)
        ],
        "uniquePlans": len({tuple(r["target"]) for r in good}),
        "untrainedPlans": sum(novel(r["target"]) for r in good),
        "voices": dict(sorted(Counter(r["voice"] for r in rows).items())),
    }


def info(path):
    return json.loads(path.read_text())


def check(args):
    additional = [
        r
        for f in ("grow", "contrast", "extension")
        for r in read(DATA / (f + ".jsonl"))
    ]
    training = kept() + additional
    dev = read(DATA / "dev.jsonl")
    verify(training, True)
    verify(old_prompts() + additional + dev)
    assert len(keys()) == 96 and not any(novel(k) for k in keys())
    assert (
        len(training) == 4976
        and len(dev) == 120
        and all(r["voice"][1] == "4" for r in dev)
    )
    assert len({r["id"] for r in training + dev}) == 5096
    assert sum(r["target"] is not None for r in training) == 3600
    assert sum(r["target"] is not None for r in dev) == 80
    folder = args.model
    config = info(folder / "config.json")
    history = info(folder / "history.json")
    assert history["sha256"] == sha((folder / "weights.npz").read_bytes())
    assert config["lexicalSHA256"] == sha((folder / "lexical.npz").read_bytes())
    assert 50000 <= config["parameters"] <= 300000
    if config.get("guard"):
        assert config["guard"] == sha((folder / "guard.npz").read_bytes())
    if config.get("add"):
        assert info(folder / "extra/history.json")["sha256"] == sha(
            (folder / "extra/weights.npz").read_bytes()
        )
    hashes = set(info(folder / "hashes.json"))
    assert len(hashes) == len(training) + len(dev)
    assert not any(k in config for k in ("target", "transcript", "textPrompt"))
    report = {
        "train": cohort(training),
        "development": cohort(dev),
        "model": config["acoustic"],
        "headParameters": config["parameters"],
        "trainDevPCMs": len(hashes),
    }
    if args.test is not None:
        test = read(args.test)
        validate(test)
        meaning = [row for _, group in forms(args.round) for row in group]
        assert [
            {k: v for k, v in row.items() if k != "text"} for row in test
        ] == meaning
        m = cohort(test)
        assert m["untrainedPlans"] == 24 and m["uniquePlans"] == 120
        report["test"] = m
        report["testSHA256"] = sha(args.test.read_bytes())
    if args.results:
        assert args.test
        docs = info(args.results / "environment.json")
        assert docs["artifacts"][args.test.name] == report["testSHA256"]
        for name in [*folder.rglob("*.npz"), folder / "config.json"]:
            assert docs["artifacts"][str(name.relative_to(folder))] == sha(
                name.read_bytes()
            )
        assert docs["seed"] == config["seed"]
        seen = set()
        with gzip.open(args.results / "runs.jsonl.gz") as f:
            for data in f:
                record = json.loads(data)
                assert record["sha256"] not in hashes
                hashes.add(record["sha256"])
                assert record["id"] not in seen
                seen.add(record["id"])
                for path in record["runs"]:
                    if path["mode"] in ("direct", "staged"):
                        assert path["decode"] == 0
                        assert all(e["transcript"] is None for e in path["events"])
        assert seen == {r["id"] for r in test}
        report["distinctPCMIncludingTest"] = len(hashes)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--model", type=Path, default=HERE / "model")
    p.add_argument("--test", type=Path)
    p.add_argument("--round", type=int, default=0)
    p.add_argument("--results", type=Path)
    check(p.parse_args())
