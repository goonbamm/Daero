"""Development only. A veto uses acoustic evidence, no text during inference."""

import argparse
import json
from pathlib import Path

import numpy as np
from adjacent import CONTEXT, PRIOR, ROOT

# isort: split
from calibrate import table, timings
from calibrate_agreement import cached
from common import read
from consensus import HEAD, gate, proposals
from guard import Guard
from live import Staged
from local import Local
from policy import estimates
from splits import rows


def data(work, second, third=None):
    dev = rows()[1]

    def unknown(key, count):
        return [{"id": key + str(i), "target": None} for i in range(count)]

    yield "dev", dev, work / "cache"
    yield "shift", dev, work / "jitter"
    yield (
        "pairs",
        [r for r in read(ROOT / "data/pairs.jsonl") if r["split"] == "dev"],
        work / "cache",
    )
    yield "second", read(CONTEXT / "data/holdout.jsonl"), second
    yield "read2", unknown("read", 64), second
    if third:
        yield "third", read(PRIOR / "data/holdout.jsonl"), third
        yield "read3", unknown("fleurs", 45), third
        yield "long3", unknown("longer", 19), third


def samples(utterances, folder):
    for row in utterances:
        with np.load(folder / (row["id"] + ".npz"), allow_pickle=False) as f:
            x, before, size = f["x"], int(f["before"]), int(f["samples"])
            if "trail" in f:
                size += 16 * int(f["trail"])
        end = ((size + 5119) // 5120) * 8
        assert before < end <= len(x)
        yield [x[i : i + 8] for i in range(0, before, 8)] + [x[before:end]]


def check_guard(guard, rows, folder, target):
    scores = []
    high = 0.0
    for row, chunks in zip(rows, samples(rows, folder), strict=True):
        turn = guard.stream()
        parts = [turn.accept(chunk) for chunk in chunks]
        scores.extend(parts)
        if target:
            # All snapshots including finish for Local. The original
            # detector used more padding at finish, so compare prefixes.
            end = None if isinstance(guard, Local) else -1
            ref = target[row["id"]][:end]
            if len(ref):
                high = max(high, float(np.abs(ref - parts[:end]).max()))
                np.testing.assert_allclose(parts[:end], ref, rtol=1e-4, atol=2e-4)
    return np.array(scores), high


def grade(z, offsets, utterances, limits, base):
    steps = estimates(z)
    seq = [steps[i:j] for i, j in zip([0, *offsets[:-1]], offsets, strict=True)]
    result = table(utterances, seq, limits, base)
    return {
        k: result[k]
        for k in ("final", "early40", "clean40", "wrong", "false", "outsideDraft")
    }


def compare(args):
    meta = json.loads((args.detector / "history.json").read_text())
    detector = Local if meta["type"] == "local" else Guard
    guard = detector(args.detector / "guard.npz", meta["sha256"])
    base = Staged(HEAD).settings.policy
    rules = [
        {"floor": f, "vetoAbove": v}
        for f in (0.6, 0.5, 0.4)
        for v in (None, 4.0, 2.0, 0.0)
    ]
    trials = [{"rule": r} for r in rules]
    for key, utterances, folder in data(args.work, args.second, args.third):
        a, b, offsets = cached(utterances, folder, True)
        limits = timings(utterances, folder)
        z, quality = proposals(a, b, 0.5, False)
        with np.load(args.detector / "dev.npz", allow_pickle=False) as ref:
            logit, err = check_guard(
                guard, utterances, folder, ref if key == "dev" else None
            )
        assert logit.shape == quality.shape
        for entry in trials:
            v = entry["rule"]["vetoAbove"]
            evidence = quality if v is None else np.where(logit > v, 0, quality)
            gated = gate(z, evidence, entry["rule"]["floor"])
            entry[key] = grade(gated, offsets, utterances, limits, base)
        if key == "dev":
            maximum = err
    assert trials[0]["second"]["final"] == 95
    if args.third:
        assert trials[0]["third"]["final"] == 98
    return {
        "checkpoint": meta["sha256"],
        "commonPrefixMaxDiff": maximum,
        "trials": trials,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k in ("work", "second", "detector"):
        p.add_argument(k, type=Path)
    p.add_argument("--third", type=Path)
    print(json.dumps(compare(p.parse_args()), indent=2))
