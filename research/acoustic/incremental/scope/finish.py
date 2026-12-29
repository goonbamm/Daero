"""One follow-up comparison focusing on the final decision only."""

import argparse
import json
from pathlib import Path

import numpy as np
from adjacent import ROOT

# isort: split
from assess import check_guard, data, grade
from calibrate import timings
from calibrate_agreement import cached
from consensus import HEAD, gate, proposals
from live import Staged
from local import Local


def compare(work, second, third, detector):
    config = json.loads((detector / "history.json").read_text())
    guard = Local(detector / "guard.npz", config["sha256"])
    settings = Staged(HEAD).settings.policy
    variants = [
        {"floor": 0.6, "allowBelow": 4},
        {"floor": 0.4, "allowBelow": 4},
        {"floor": 0.5, "allowBelow": 0},
        {"floor": 0.4, "allowBelow": 0},
    ]
    out = [{"rule": v} for v in variants]
    for name, items, folder in data(work, second, third):
        a, b, offsets = cached(items, folder, True)
        limits = timings(items, folder)
        z, quality = proposals(a, b, 0.5, False)
        scores, _ = check_guard(guard, items, folder, None)
        for record in out:
            v = record["rule"]
            floors = np.full(len(z), 0.6)
            end = offsets - 1
            floors[end] = np.where(scores[end] <= v["allowBelow"], v["floor"], 0.6)
            gated = gate(z, np.where(scores > 4, 0, quality), floors)
            record[name] = grade(gated, offsets, items, limits, settings)
        if name == "second":
            assert out[0][name]["final"] == 93
        if name == "third":
            assert out[0][name]["false"] == 5
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=ROOT.name)
    for k in ("work", "second", "third", "detector"):
        p.add_argument(k, type=Path)
    a = p.parse_args()
    print(json.dumps(compare(**vars(a)), indent=2))
