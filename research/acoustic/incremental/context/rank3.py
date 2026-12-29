"""Fixed development ranking, original and time-shifted utterances. No test set."""

import argparse
import itertools
import json
from dataclasses import asdict
from functools import partial
from pathlib import Path
from shutil import copyfile

import numpy as np
from development import ROOT
from splits import rows
from stream_eval import stream, summarize

# isort: split
from calibrate import compare as search
from calibrate import load, timings
from common import read, sha
from export import write
from guard import Guard
from increment import Weights, adjust, combine
from lexical import Blend, fuse
from policy import estimates
from screen import CAP, demo


def hashes(old, work):
    items = {}
    for group in rows():
        for r in group:
            key = r["id"]
            base = old if key.startswith(("train", "more")) else work
            with np.load(base / "cache" / (key + ".npz"), allow_pickle=False) as data:
                items[key] = str(data["sha256"])
    assert len(items) == len(set(items.values())) == 5120
    return items


def evaluate(a):
    raw = a.dest / "results"
    raw.mkdir(exist_ok=True, parents=True)
    model = a.dest / "model"
    model.mkdir(exist_ok=True, parents=True)
    if any(model.iterdir()):
        raise FileExistsError("Use a fresh export location")
    compare = partial(search, extended=True)
    _, dev = rows()
    items = hashes(a.old, a.root)
    checksum = sha(json.dumps(items, sort_keys=True).encode())
    times = timings(dev, a.root / "cache") + timings(dev, a.root / "jitter")
    a.guards = [a.guard] if a.guard else []
    check, gold = demo(a)
    histories = {}
    predictions = {}
    gaps = {}
    for name in [*a.models, *a.guards]:
        folder = a.root / name
        histories[name] = h = json.loads((folder / "history.json").read_text())
        assert h["audio"] == checksum and h["train"] == 4976
        is_guard = name in a.guards
        assert is_guard or h["dev"] == 144
        ref = load(dev, folder)
        weights = (
            Guard(folder / "guard.npz", h["sha256"]) if is_guard else Weights(folder)
        )
        online = stream(dev, a.root / "cache", weights, guard=is_guard)
        gap = max(float(np.abs(x - y).max()) for x, y in zip(ref, online, strict=True))
        assert gap < 0.0001, (name, gap)
        gaps[name] = {"updates": sum(len(x) for x in online), "maxAbsLogitError": gap}
        predictions[name] = online + stream(
            dev, a.root / "jitter", weights, guard=is_guard
        )
    options = []

    def candidate(first, second=None, guard=None, support=False):
        label = first
        count = histories[first]["parameters"]
        values = predictions[first]
        z = check[first]
        if second:
            count += histories[second]["parameters"]
            if count > CAP:
                return
            label += ("+support:" if support else "+") + second
            values = [
                combine(x, y, support_only=support)
                for x, y in zip(values, predictions[second], strict=True)
            ]
            z = combine(z, check[second], support_only=support)
        if guard:
            count += histories[guard]["parameters"]
            if count > CAP:
                return
            label += "+" + guard
            values = [
                adjust(x, q) for x, q in zip(values, predictions[guard], strict=True)
            ]
            z = adjust(z, check[guard])
        choice = compare(dev, times, label, values, (estimates(z), gold))
        options.append(
            {
                **choice,
                "base": first,
                "add": second,
                "supportOnly": support,
                "guard": guard,
                "parameters": count,
            }
        )

    for name in a.models:
        candidate(name)
    for x, y in itertools.combinations(a.models, 2):
        if Path(x).name != Path(y).name:
            candidate(x, y)
            if Path(x).name == "channels":
                candidate(x, y, support=True)
            if Path(y).name == "channels":
                candidate(y, x, support=True)
    if a.guard:
        for opt in options.copy():
            candidate(opt["base"], opt["add"], a.guard, opt["supportOnly"])
    win = max((o for o in options if o["legacyExample"]), key=lambda o: o["rank"])
    # Keep the full-size original data as an ablation. Never deploy or
    # ensemble it here: the shared training and development sets are fixed.
    controls = {}
    for label in ("control/simple/pool", "intermediate/simple/pool"):
        ablation = a.root / label
        old = Weights(ablation)
        control = load(dev, ablation) + stream(dev, a.root / "jitter", old)
        reference = compare(dev, times, label, control)
        controls[label] = {
            "history": json.loads((ablation / "history.json").read_text()),
            "scores": reference,
        }
    write(raw / "control.json", controls)
    # Direct model choice is complete before the decoder comparisons.
    acoustic = predictions[win["base"]]
    if win["add"]:
        acoustic = [
            combine(x, y, support_only=win["supportOnly"])
            for x, y in zip(acoustic, predictions[win["add"]], strict=True)
        ]
    if win["guard"]:
        folder = a.root / win["guard"]
        copyfile(folder / "guard.npz", model / "guard.npz")
        copyfile(folder / "history.json", model / "guard.json")
        acoustic = [
            adjust(x, q)
            for x, q in zip(acoustic, predictions[win["guard"]], strict=True)
        ]
    lm = a.root / "round3/lexical"
    assert {r["id"]: r["hash"] for r in read(lm / "decoded.jsonl")} == items
    histories["lexical"] = json.loads((lm / "history.json").read_text())
    with np.load(lm / "shifted.npz", allow_pickle=False) as f:
        text = load(dev, lm) + [f[r["id"]] for r in dev]
    lexical = compare(dev, times, "lexical", text)
    options.append(lexical)
    hybrids = []
    for i, pair in enumerate([(0, 0.4), (0.15, 0.3), (0.25, 0.5), (0.4, 0.6)]):
        blend = Blend(*pair)
        fused = [fuse(x, y, blend) for x, y in zip(acoustic, text, strict=True)]
        hybrids.append(
            {**compare(dev, times, f"joint{i}", fused), "blend": asdict(blend)}
        )
    joint = max(hybrids, key=lambda x: x["rank"])
    options.extend(hybrids)
    copyfile(lm / "lexical.npz", model / "lexical.npz")
    for name, path in [(win["base"], model), (win["add"], model / "extra")]:
        if not name:
            continue
        path.mkdir(exist_ok=True)
        for file in ["weights.npz", "history.json"]:
            copyfile(a.root / name / file, path / file)
    write(
        model / "config.json",
        {
            "seed": histories[win["base"]]["seed"],
            "acoustic": win["name"],
            "parameters": win["parameters"],
            "add": win["add"],
            "supportOnly": win["supportOnly"],
            "guard": histories[win["guard"]]["sha256"] if win["guard"] else None,
            "staged": win["policy"],
            "lexical": lexical["policy"],
            "lexicalSHA256": histories["lexical"]["sha256"],
            "joint": joint["policy"],
            "blend": joint["blend"],
        },
    )
    write(model / "hashes.json", sorted(items.values()))
    write(raw / "selection.json", options)
    write(raw / "training.json", histories)
    for key, cache in [("metrics", "cache"), ("jitter", "jitter")]:
        assert win[key] == summarize(dev, a.root / cache, model)
    prior = ROOT.parent / "model"
    write(
        raw / "streams.json",
        {
            "verified": win["name"],
            "comparisons": gaps,
            "previous": summarize(dev, a.root / "cache", prior),
            "previousShifted": summarize(dev, a.root / "jitter", prior),
        },
    )
    print("Selected", win["name"], win["parameters"], win["policy"], flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k in ["old", "root", "zipformer", "example", "dest"]:
        p.add_argument(k, type=Path)
    p.add_argument("models", nargs="+")
    p.add_argument("--guard")
    evaluate(p.parse_args())
