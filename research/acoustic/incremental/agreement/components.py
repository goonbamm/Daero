"""Supplementary post hoc decomposition on the released PCM. No timing or model selection."""

import argparse
import gzip
import json
from collections import Counter
from pathlib import Path

import numpy as np
from paths import HERE

# isort: split
from common import read, sha
from consensus import HEAD, Consensus, Rule
from features import blocks, load
from live import Staged
from policy import Decision
from zipstream import ZipStream


def extract(encoder, data):
    # One encoder scan suffices for both tails. The compact tail is a prefix
    # of the normal one, as checked at every packet count in check_finish.py.
    turn = encoder.stream(decode=False)
    pre = []
    active = 0
    for b in data:
        active += int(np.max(np.abs(np.frombuffer(b, "<i2").astype(np.int32))) >= 164)
        frames = turn.accept(b)
        if len(frames):
            pre.append((frames, active >= 3))
    tail = turn.finish()
    short = 8 * ((len(data) + 3) // 4 - len(pre))
    assert 0 < short <= len(tail) and len(tail) - short in (0, 8)
    assert not turn.decode_ms
    return pre, tail, short, active >= 3


def sequence(model, compact, parts):
    pre, tail, short, usable = parts
    decision = Decision(model.settings.policy)
    state = model.weights.stream()
    picks = []
    for frames, active in pre:
        value = state.accept(frames)
        picks.append(decision.accept(value, False) if active else None)
    if isinstance(model, Consensus):
        state.ending = True
    value = state.accept(tail[:short] if compact else tail)
    picks.append(decision.accept(value, True) if usable else None)
    return picks


def compare(a):
    old = Staged(HEAD)
    mean = Consensus(Rule(0.5, 0, 0))
    confirmed = Consensus()
    modes = {
        "previous": (old, False),
        "shortOnly": (old, True),
        "meanShort": (mean, True),
        "agreementFull": (confirmed, False),
        "staged": (confirmed, True),
    }
    models = ZipStream(a.zipformer)
    targets = {x["id"]: x["target"] for x in read(HERE / "data/holdout.jsonl")}
    outcomes = {}
    counts = {key: Counter() for key in modes}
    changed = Counter()
    waves = Counter()
    transitions = {"supported": Counter(), "outside": Counter()}
    with gzip.open(a.results / "runs.jsonl.gz") as f:
        for item in map(json.loads, f):
            key = item["id"]
            assert key not in outcomes
            audio = load(a.wav / (key + ".wav"))
            assert sha(audio) == item["sha256"]
            data = list(blocks(audio))
            gold = targets[key]
            parts = extract(models, data)
            runs = {r["mode"]: r for r in item["runs"]}
            results = {}
            for name, (model, short) in modes.items():
                picks = sequence(model, short, parts)
                if name in runs:
                    # Check every intermediate and final decision against the
                    # two corresponding routes from the timed, VM-scored trial.
                    assert picks == [e["prediction"] for e in runs[name]["events"]]
                wrong = any(p and p != gold for p in picks[:-1])
                last = picks[-1]
                result = counts[name]
                if gold:
                    result["final"] += int(last == gold)
                    result["wrongFinal"] += int(last is not None and last != gold)
                    result["abstain"] += int(last is None)
                    result["wrongDraft"] += int(wrong)
                else:
                    result["outsideFinal"] += int(last is not None)
                    result["outsideDraft"] += int(wrong)
                results[name] = {"prediction": last, "wrongDraft": wrong}
            for left, right in (("previous", "shortOnly"), ("agreementFull", "staged")):
                assert results[left]["wrongDraft"] == results[right]["wrongDraft"]
                changed[left] += int(
                    results[left]["prediction"] != results[right]["prediction"]
                )
            previous = outcome(results["previous"]["prediction"], gold)
            current = outcome(results["staged"]["prediction"], gold)
            transitions["supported" if gold else "outside"][
                previous + "->" + current
            ] += 1
            if gold:
                waves["original"] += len(parts[1]) // 8
                waves["compact"] += parts[2] // 8
                waves["oneLess"] += int(parts[2] < len(parts[1]))
            outcomes[key] = results
            if len(outcomes) % 30 == 0:
                print(len(outcomes), flush=True)
    assert set(outcomes) == set(targets) and len(targets) == 180
    summary = json.loads((a.results / "summary.json").read_text())["categories"]
    for key in ("staged", "previous"):
        assert counts[key]["final"] == summary["positive"][key]["pass"]
        assert counts[key]["wrongDraft"] == summary["positive"][key]["wrong"]
        assert counts[key]["outsideFinal"] == summary["outside"][key]["app"]
    return {
        "criteria": "exact prediction, no timing, all 180 trials",
        "counts": counts,
        "previousToStaged": transitions,
        "differentFinalAfterShortening": changed,
        "positiveFinishChunks": waves,
        "outcomes": outcomes,
    }


def outcome(value, truth):
    if value is None:
        return "abstain"
    return "correct" if value == truth else "wrong"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("zipformer", "wav", "results", "out"):
        parser.add_argument(name, type=Path)
    a = parser.parse_args()
    if a.out.exists():
        raise FileExistsError("Choose a fresh output")
    result = compare(a)
    print(
        result["counts"],
        result["differentFinalAfterShortening"],
        result["positiveFinishChunks"],
    )
    a.out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n")
