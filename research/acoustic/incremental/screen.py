"""Compare constrained acoustic combinations on the development set only."""

import argparse
import itertools
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np
from calibrate import compare, load, timings
from common import BASE, DATA, read
from guard import Guard
from increment import Weights, adjust, combine
from lexical import Blend, Reader, fuse
from policy import estimates

CAP = 300000


def demo(args):
    from features import features, load
    from zipstream import ZipStream

    x, n = features(ZipStream(args.zipformer), load(args.example))
    pieces = [x[i : i + 8] for i in range(0, n, 8)] + [x[n:]]
    results = {}
    for name in args.models:
        m = Weights(args.root / name).stream()
        results[name] = np.stack([m.advance(a) for a in pieces])
    for name in args.guards:
        folder = args.root / name
        m = Guard(
            folder / "guard.npz",
            json.loads((folder / "history.json").read_text())["sha256"],
        ).stream()
        results[name] = np.array([m.accept(a) for a in pieces])
    return results, read(BASE / "demo.jsonl")[0]["target"]


def perturbed(args, rows):
    # Same utterances, different position in the 320 ms update cycle.
    encoders = {name: Weights(args.root / name) for name in args.models}
    guards = {
        name: Guard(
            args.root / name / "guard.npz",
            json.loads((args.root / name / "history.json").read_text())["sha256"],
        )
        for name in args.guards
    }
    reader = Reader(args.root / "full/lexical")
    result = {k: [] for k in [*encoders, *guards, "full/lexical"]}
    for r in rows:
        with np.load(args.root / "jitter" / (r["id"] + ".npz")) as f:
            x, n, text = f["x"], int(f["before"]), f["text"]
        chunks = [x[i : i + 8] for i in range(0, n, 8)] + [x[n:]]
        assert len(chunks) == len(text)
        for key, model in encoders.items():
            state = model.stream()
            result[key].append(np.stack([state.advance(c) for c in chunks]))
        for key, guard in guards.items():
            state = guard.stream()
            result[key].append(np.array([state.accept(c) for c in chunks]))
        result["full/lexical"].append(np.stack([reader.logits(t) for t in text]))
    return result


def run(args):
    rows = read(DATA / "dev.jsonl")
    times = timings(rows, args.root / "cache") + timings(rows, args.root / "jitter")
    jitter = perturbed(args, rows)

    def inputs(name):
        return load(rows, args.root / name) + jitter[name]

    def params(name):
        return json.loads((args.root / name / "history.json").read_text())["parameters"]

    models = {name: inputs(name) for name in args.models}
    check, expected = demo(args)
    trial = []

    def evaluate(label, values, name, extra=None, guard=None):
        size = (
            params(name)
            + (params(extra) if extra else 0)
            + (params(guard) if guard else 0)
        )
        assert size <= CAP
        z = check[name]
        if extra:
            z = combine(z, check[extra])
        if guard:
            z = adjust(z, check[guard])
        sample = (estimates(z), expected)
        trial.append(
            {
                **compare(rows, times, label, values, sample),
                "base": name,
                "add": extra,
                "guard": guard,
                "parameters": size,
            }
        )

    for name, x in models.items():
        evaluate(name, x, name)
    primary = [x for x in args.models if x.startswith("full/")]
    for a, b in itertools.combinations(primary, 2):
        if params(a) + params(b) <= CAP and Path(a).name != Path(b).name:
            logits = [combine(x, y) for x, y in zip(models[a], models[b], strict=True)]
            evaluate(a + "+" + b, logits, a, extra=b)
    for guard in args.guards:
        scores = inputs(guard)
        for name, values in models.items():
            if name in primary and params(name) + params(guard) <= CAP:
                combo = [adjust(x, y) for x, y in zip(values, scores, strict=True)]
                evaluate(name + "+" + guard, combo, name, guard=guard)
    winner = max((x for x in trial if x["legacyExample"]), key=lambda x: x["rank"])
    acoustic = models[winner["base"]]
    if winner["add"]:
        acoustic = [
            combine(x, y) for x, y in zip(acoustic, models[winner["add"]], strict=True)
        ]
    if winner["guard"]:
        veto = inputs(winner["guard"])
        acoustic = [adjust(x, y) for x, y in zip(acoustic, veto, strict=True)]
    lexical = inputs("full/lexical")
    trial.append(compare(rows, times, "lexical", lexical))
    for k, pair in enumerate([(0, 0.4), (0.15, 0.3), (0.25, 0.5), (0.4, 0.6)]):
        rule = Blend(*pair)
        combo = [fuse(x, y, rule) for x, y in zip(acoustic, lexical, strict=True)]
        trial.append(
            {
                **compare(rows, times, "joint" + str(k), combo),
                "acoustic": winner["name"],
                "blend": asdict(rule),
            }
        )
    print("selected", winner["name"], winner["parameters"])
    args.out.write_text(json.dumps(trial, indent=2) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("root", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("zipformer", type=Path)
    p.add_argument("example", type=Path)
    p.add_argument("models", nargs="+")
    p.add_argument("--guards", nargs="*", default=[])
    run(p.parse_args())
