"""Check stream isolation, stop behavior, the local VM and online/batch agreement."""

import argparse
from pathlib import Path

import numpy as np
from paths import HERE

# isort: split
from calibrate_agreement import cached
from check_incremental import check_model, raises
from consensus import Consensus, Rule, gate, proposals
from splits import rows
from targets import WIDTHS


def votes():
    logits = np.zeros((1, sum(WIDTHS)), dtype=np.float32)
    start = 0
    for size in WIDTHS:
        logits[:, start] = 20
        start += size
    z, s = proposals(logits, logits, 0.5, False)
    np.testing.assert_array_equal(z, logits)
    assert s[0] > 0.99
    # Support can be high in both heads even when the field is disputed.
    other = logits.copy()
    other[0, :2] = [0, 20]
    z, s = proposals(logits, other, 0.5, False)
    checked = gate(z, s, 0.6)
    np.testing.assert_array_equal(z[:, :-2], checked[:, :-2])
    assert s[0] < 0.01 and checked[0, -1] < 0
    for values in [(-0.1, 0, 0), (0.5, 0.4, 0.5), (1, 2, 0)]:
        raises(ValueError, Rule, *values)


def compare(model, folder):
    dev = rows()[1]
    a, b, offsets = cached(dev, folder, True)
    rule = model.weights.rule
    z, index = proposals(a, b, rule.mix, rule.core)
    floors = np.full(len(z), rule.draft)
    floors[offsets - 1] = rule.final
    expected = gate(z, index, floors)
    observed = []
    for row in dev:
        with np.load(folder / (row["id"] + ".npz"), allow_pickle=False) as f:
            frames = f["x"]
            n = int(f["before"])
            samples = int(f["samples"]) + (int(f["trail"]) * 16 if "trail" in f else 0)
        end = 8 * ((samples + 5119) // 5120)
        step = model.weights.stream()
        assert step.advance(frames[:0]) is None
        for i in range(0, n, 8):
            observed.append(step.advance(frames[i : i + 8]))
        step.ending = True
        observed.append(step.advance(frames[n:end]))
    np.testing.assert_array_equal(expected, np.stack(observed))
    print(
        folder.name, len(dev), "utterances,", len(observed), "exactly matching updates"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=HERE.name)
    p.add_argument("zipformer", type=Path)
    p.add_argument("example", type=Path)
    p.add_argument("--work", type=Path)
    a = p.parse_args()
    votes()
    model = Consensus()
    check_model(a.zipformer, model, a.example)
    if a.work:
        for kind in ("cache", "jitter"):
            compare(model, a.work / kind)
