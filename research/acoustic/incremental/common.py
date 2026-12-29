"""Keep data ownership and splits explicit. No downloads or network at import time."""

import hashlib
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
BASE = HERE.parent
sys.path.insert(0, str(BASE))


def read(path):
    return [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line
    ]


def save(rows, path):
    path.write_text(
        "".join(
            json.dumps(x, ensure_ascii=False, separators=(",", ":")) + "\n"
            for x in rows
        ),
        encoding="utf-8",
    )


def sha(data):
    return hashlib.sha256(data).hexdigest()


def normal(s):
    return re.sub(r"[\s.?!,·~'\"…]", "", s)


def original():
    return read(BASE / "goals.jsonl") + read(BASE / "extra.jsonl")


def keys():
    return list({tuple(r["target"]): None for r in original() if r["split"] == "train"})


def kept():
    return [r for r in original() if r["split"] in ("train", "negative")]


def old_prompts():
    return original() + read(BASE / "blind.jsonl") + read(BASE / "demo.jsonl")


def verify(rows, training=False):
    ids = set()
    phrases = set()
    seeds = set()
    allowed = set(keys())
    for r in rows:
        assert (
            re.fullmatch("(?:[a-z]+[0-9]{3,5}|example)", r["id"]) and r["id"] not in ids
        ), r
        assert normal(r["text"]) not in phrases and len(r["text"]) <= 90, r
        assert r["seed"] not in seeds and type(r["seed"]) is int, r
        assert r["voice"] in {p + s for p in "FM" for s in "12345"}, r
        target = r["target"]
        if target is not None:
            field, team, op, compare, limit = target
            assert (
                field in ("점수", "시간", "금액", "무게")
                and type(team) == bool
                and op in ("sum", "mean", "high")
            ), r
            assert (compare == "none" and limit == 0) or (
                compare in ("ge", "gt") and limit in (10, 20)
            ), r
            if training:
                assert tuple(target) in allowed, r
        if training:
            assert r["voice"][1] in "123" and r["split"] in ("train", "negative"), r
        ids.add(r["id"])
        seeds.add(r["seed"])
        phrases.add(normal(r["text"]))


def validate(test):
    training = [r for r in old_prompts() if r["split"] in ("train", "negative")]
    aux = []
    for f in ["grow", "contrast", "extension"]:
        aux.extend(read(DATA / (f + ".jsonl")))
    verify(training + aux, True)
    verify(old_prompts() + aux + read(DATA / "dev.jsonl") + test)
    assert all(r["voice"] in ("F5", "M5") for r in test)
    assert len(test) == 180 and sum(r["target"] is not None for r in test) == 120
    assert len({tuple(r["target"]) for r in test if r["target"]}) == 120
    assert sum(r["split"] == "near" for r in test) == 36
    assert all(
        r["split"] in ("positive", "near", "far")
        and ((r["target"] is not None) == (r["split"] == "positive"))
        for r in test
    )
