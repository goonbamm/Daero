"""Independent raw-batch and streaming checks against the training graph."""

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from adjacent import ROOT

# isort: split
from assess import samples
from fit_local import Spans
from fit_pairs import pairs
from local import MEMORY, REDUCED, Local
from splits import rows


def check(folder, work):
    torch.set_num_threads(1)
    card = json.loads((folder / "history.json").read_text())
    predictor = Local(folder / "guard.npz", card["sha256"])
    net = Spans(41)
    inputs = {
        k: torch.from_numpy(v)
        for k, v in predictor.w.items()
        if k not in ("center", "scale")
    }
    report = net.load_state_dict(inputs, strict=False)
    assert not report.unexpected_keys
    assert set(report.missing_keys) == {"aux.weight", "aux.bias"}
    net.eval()
    assert sum(x.numel() for x in inputs.values()) == card["parameters"]
    lengths = {}
    worst = 0.0
    total = 0
    for name, dev in [("dev", rows()[1]), ("contrast", pairs()[1])]:
        tests = 0
        with np.load(folder / (name + ".npz"), allow_pickle=False) as saved:
            for row, parts in zip(dev, samples(dev, work / "cache"), strict=True):
                state = predictor.stream()
                assert state.accept(parts[0][:0]) is None
                scores = np.array([state.accept(v) for v in parts])
                assert state.state.size == MEMORY * REDUCED and np.all(
                    scores[:-1] <= scores[1:]
                )
                assert state.accept(parts[0][:0]) == scores[-1]
                x = np.vstack(parts)
                with torch.no_grad():
                    raw = torch.from_numpy(
                        (x - predictor.w["center"]) * predictor.w["scale"]
                    )
                    logits = net(raw[None])[0, :, 0].cummax(0).values.numpy()
                expected = logits[np.cumsum([len(t) for t in parts]) - 1]
                np.testing.assert_allclose(scores, expected, rtol=1e-4, atol=2e-4)
                np.testing.assert_allclose(
                    scores, saved[row["id"]], rtol=1e-4, atol=2e-4
                )
                np.testing.assert_allclose(
                    predictor.stream().accept(x), scores[-1], rtol=1e-4, atol=2e-4
                )
                worst = max(worst, float(abs(scores - expected).max()))
                tests += len(scores)
        lengths[name] = tests
        total += tests
    try:
        predictor.stream().accept(np.zeros((7, 512), dtype=np.float32))
    except ValueError:
        pass
    else:
        raise AssertionError("Accepted an incomplete chunk")
    return {
        "checkpoint": card["sha256"],
        "calls": lengths,
        "total": total,
        "maxError": worst,
        "stateFloats": MEMORY * REDUCED + 1,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=ROOT.name)
    p.add_argument("folder", type=Path)
    p.add_argument("work", type=Path)
    a = p.parse_args()
    print(json.dumps(check(a.folder, a.work), indent=2))
