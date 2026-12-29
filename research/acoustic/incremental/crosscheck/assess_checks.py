"""Run the two predeclared end checks once on existing development caches."""

import argparse
import gzip
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SCOPE = HERE.parent / "scope"
sys.path.insert(0, str(SCOPE))
from adjacent import CONTEXT, PRIOR

# isort: split
from agreement.consensus import HEAD, Consensus, Rule
from assess import samples
from calibrate import table, timings
from common import read
from compare import Check, Support
from lexical import Reader
from splits import rows
from zipstream import ZipStream


def cohorts(a):
    dev = rows()[1]
    yield "dev", dev, a.work / "cache", None
    yield "shift", dev, a.work / "jitter", None
    yield (
        "pairs",
        [r for r in read(SCOPE / "data/pairs.jsonl") if r["split"] == "dev"],
        a.work / "cache",
        None,
    )
    for name, base in (("second", CONTEXT), ("third", PRIOR), ("fourth", SCOPE)):
        with gzip.open(base / "results/runs.jsonl.gz") as f:
            history = {r["id"]: r["sha256"] for r in map(json.loads, f)}
        yield name, read(base / "data/holdout.jsonl"), getattr(a, name), history


def evaluate(a):
    prior = Consensus()
    no_check = Consensus(Rule(0.5, 0.6, 0.4))
    support = Support()
    reader = Reader(HEAD)
    model = ZipStream(a.zipformer, decode=True)
    policy = prior.settings.policy
    counts = {}
    checks = steps = 0
    for name, docs, folder, known in cohorts(a):
        if known is not None:
            for r in docs:
                with np.load(folder / (r["id"] + ".npz"), allow_pickle=False) as item:
                    assert str(item["hash"]) == known[r["id"]]
        sequences = {k: [] for k in ["agreement", "relaxed", "A", "B"]}
        for chunks in samples(docs, folder):
            streams = {
                "agreement": prior.weights.stream(),
                "relaxed": no_check.weights.stream(),
                "A": Check(prior.weights.acoustic),
                "B": Check(prior.weights.acoustic, model.decoder(), support),
            }
            values = {}
            for key, stream in streams.items():
                seq = [stream.accept(f) for f in chunks[:-1]]
                stream.ending = True
                seq.append(stream.accept(chunks[-1]))
                values[key] = seq
                sequences[key].append(seq)
            text = streams["B"].decoder.text
            np.testing.assert_allclose(
                support.logits(text), reader.logits(text)[-2:], atol=2e-5, rtol=2e-5
            )
            for key in ("relaxed", "A", "B"):
                assert values[key][:-1] == values["agreement"][:-1]
            for key in ("A", "B"):
                assert values[key][-1].fields == values["relaxed"][-1].fields
                assert values[key][-1].support in (0.0, values["relaxed"][-1].support)
            checks += 1
            steps += len(chunks)
        limits = timings(docs, folder)
        counts[name] = {}
        for key, seq in sequences.items():
            result = table(docs, seq, limits, policy)
            counts[name][key] = {
                column: result[column]
                for column in (
                    "n",
                    "outside",
                    "final",
                    "early40",
                    "clean40",
                    "declined",
                    "wrong",
                    "outsideDraft",
                    "false",
                )
            }
        print(name, flush=True, file=sys.stderr)
    assert checks == 1020
    assert counts["fourth"]["agreement"]["final"] == 93
    assert counts["fourth"]["relaxed"]["final"] == 96

    def adequate(r):
        assert (r["n"], r["outside"]) == (120, 60)
        return (
            r["final"] >= 90
            and r["early40"] >= 84
            and r["wrong"] <= 18
            and r["false"] <= 6
        )

    eligible = {
        key: all(
            adequate(counts[group][key]) for group in ("second", "third", "fourth")
        )
        for key in ("A", "B")
    }
    return {
        "developmentOnly": True,
        "examples": checks,
        "updates": steps,
        "parameters": {"A": 267312, "B": 295314},
        "counts": counts,
        "eligibleForTiming": eligible,
        "selected": next((k for k, ok in eligible.items() if ok), None),
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k in ("zipformer", "work", "second", "third", "fourth"):
        p.add_argument(k, type=Path)
    print(json.dumps(evaluate(p.parse_args()), indent=2))
