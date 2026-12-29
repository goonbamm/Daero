"""Quantify the separate benefits and risks of preparing an editable form before an app."""

import argparse
import json
from pathlib import Path

from common import DATA, read

# isort: split
from calibrate import load, timings
from live import Partial, Settings
from policy import Decision, Policy, estimates


def preview(rows, seq, flags, settings):
    useful = wrong = outside = cue = negative_input = 0
    for r, prefix, before in zip(rows, seq, flags, strict=True):
        gate = Decision(settings.policy)
        tracker = Partial(settings)
        target = r["target"]
        bad = any_cue = good = inputs = False
        for step, flag in zip(prefix[:-1], before, strict=True):
            key = gate.accept(step, False)
            p = tracker.accept(step)
            if key or not p:
                continue
            any_cue = True
            field = p.get("field")
            group = p.get("team")
            if field or group:
                inputs = True
            if target:
                f, g, o, c, v = target
                error = bool(
                    (field and field != f)
                    or (group and not g)
                    or (p.get("op") and p["op"] != o)
                    or (p.get("filter") and p["filter"] != [c, v])
                )
                good |= flag and bool(field or group) and not error
                bad |= error
        if target:
            useful += good
            wrong += bad
            cue += any_cue
        else:
            outside += any_cue
            negative_input += inputs
    return {
        "input40": useful,
        "cue": cue,
        "wrong": wrong,
        "outside": outside,
        "outsideInput": negative_input,
    }


def run(args):
    rows = read(DATA / "dev.jsonl")
    limits = timings(rows, args.cache)
    options = json.loads(args.policies.read_text())
    out = []
    for path in args.models:
        name = path.parent.name + "/" + path.name
        match = next(x for x in options if x["name"] == name)
        series = [estimates(x) for x in load(rows, path)]
        policy = Policy(**match["policy"])
        result = preview(rows, series, limits, Settings(policy))
        print(name, result)
        out.append(dict(name=name, **result))
    args.out.write_text(json.dumps(out, indent=2) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("cache", type=Path)
    p.add_argument("policies", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("models", type=Path, nargs="+")
    run(p.parse_args())
