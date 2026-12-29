"""Disentangle the two changes in the frozen fourth experiment.

Only replays the encoder once per utterance. Compare decisions, not speed.
No threshold search. No examples are used for training or model selection.
"""

import argparse
import gzip
import json
from collections import Counter
from pathlib import Path

from adjacent import ROOT

# isort: split
from agreement.consensus import Consensus, Rule
from common import read, sha
from components import extract, outcome
from features import blocks, load
from policy import Decision
from scope.scope_model import Scope
from zipstream import ZipStream


def sequence(model, parts):
    pre, tail, short, usable = parts
    decision = Decision(model.settings.policy)
    stream = model.weights.stream()
    picks = []
    for frames, active in pre:
        value = stream.accept(frames)
        picks.append(decision.accept(value, False) if active else None)
    stream.ending = True
    value = stream.accept(tail[:short])
    picks.append(decision.accept(value, True) if usable else None)
    return picks, getattr(getattr(stream, "detector", None), "last", None)


def compare(a):
    veto = Scope()
    veto.weights.rule = dict(veto.weights.rule, relaxedFinal=0.6)
    modes = {
        "previous": Consensus(),
        "vetoOnly": veto,
        "relaxAllWithoutVeto": Consensus(Rule(0.5, 0.6, 0.4)),
        "staged": Scope(),
    }
    encoder = ZipStream(a.zipformer)
    targets = {x["id"]: x["target"] for x in read(ROOT / "data/holdout.jsonl")}
    observations = {}
    counts = {key: Counter() for key in modes}
    transitions = {"supported": Counter(), "outside": Counter()}
    events = 0
    with gzip.open(a.results / "runs.jsonl.gz") as f:
        for trial in map(json.loads, f):
            key = trial["id"]
            assert key not in observations
            audio = load(a.wav / (key + ".wav"))
            assert sha(audio) == trial["sha256"]
            parts = extract(encoder, list(blocks(audio)))
            gold = targets[key]
            runs = {r["mode"]: r for r in trial["runs"]}
            sequences = {}
            scores = {}
            for name, model in modes.items():
                picks, score = sequence(model, parts)
                sequences[name] = picks
                if score is not None:
                    scores[name] = score
                if name in runs:
                    assert picks == [e["prediction"] for e in runs[name]["events"]]
                    events += len(picks)
                last = picks[-1]
                wrong = any(p and p != gold for p in picks[:-1])
                r = counts[name]
                if gold:
                    r["correct"] += int(last == gold)
                    r["wrongFinal"] += int(last is not None and last != gold)
                    r["abstain"] += int(last is None)
                    r["wrongDraft"] += int(wrong)
                else:
                    r["outsideFinal"] += int(last is not None)
                    r["outsideDraft"] += int(wrong)
            old, new = sequences["previous"], sequences["staged"]
            assert old[:-1] == sequences["relaxAllWithoutVeto"][:-1]
            assert new[:-1] == sequences["vetoOnly"][:-1]
            peak = scores["staged"]
            assert peak == scores["vetoOnly"]
            # Neither change may silently substitute a different executable plan.
            for x, y in zip(old, new, strict=True):
                assert not x or not y or x == y
            assert all(
                y is None or y == x for x, y in zip(old[:-1], new[:-1], strict=True)
            )
            if peak > 4:
                assert new[-1] is None
            elif peak <= 0:
                assert new[-1] == sequences["relaxAllWithoutVeto"][-1]
            else:
                assert new[-1] == old[-1]
            bucket = "supported" if gold else "outside"
            transitions[bucket][
                outcome(old[-1], gold) + "->" + outcome(new[-1], gold)
            ] += 1
            observations[key] = {
                "peak": round(peak, 6),
                "final": {name: seq[-1] for name, seq in sequences.items()},
            }
            if len(observations) % 30 == 0:
                print(len(observations), flush=True)
    assert set(observations) == set(targets) and len(targets) == 180
    report = json.loads((a.results / "summary.json").read_text())["categories"]
    for name in ["previous", "staged"]:
        assert counts[name]["correct"] == report["positive"][name]["pass"]
        assert counts[name]["wrongDraft"] == report["positive"][name]["wrong"]
        assert counts[name]["outsideFinal"] == report["outside"][name]["app"]
    return {
        "criterion": "exact predictions on all 180 synthetic clips, no timing",
        "checkedEvents": events,
        "counts": counts,
        "transitions": transitions,
        "cases": observations,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("zipformer", "wav", "results", "out"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    if args.out.exists():
        raise FileExistsError(args.out)
    result = compare(args)
    print(result["counts"], result["transitions"])
    args.out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n")
