"""A bounded acoustic detector. Feed observed 40 ms encoder frames only.

The receptive field of the learned detector spans the current and preceding
15 encoder frames. The shared Zipformer has its own longer causal context.
The gate uses the strongest single frame of evidence seen so far.
"""

from pathlib import Path

import numpy as np
from common import sha

LAGS = (15, 10, 6, 3, 1, 0)
REDUCED = 36
HIDDEN = 48
MEMORY = max(LAGS)


class Local:
    def __init__(self, path: Path, digest):
        if sha(path.read_bytes()) != digest:
            raise ValueError("Detector and checkpoint digest differ")
        with np.load(path, allow_pickle=False) as f:
            self.w = {k: f[k] for k in f.files}
        assert self.w["reduce.weight"].shape == (REDUCED, 512)
        assert self.w["mix.weight"].shape == (HIDDEN, len(LAGS) * REDUCED)
        assert self.w["score.weight"].shape[1] == HIDDEN
        assert self.w["score.bias"].shape == (1,)

    def stream(self):
        return LocalStream(self.w)


class LocalStream:
    def __init__(self, w):
        self.w = w
        self.state = np.zeros((MEMORY, REDUCED), dtype=np.float32)
        self.last = None

    def linear(self, x, key):
        return x @ self.w[key + ".weight"].T + self.w[key + ".bias"]

    def accept(self, frames):
        if frames.ndim != 2 or frames.shape[1] != 512 or len(frames) % 8:
            raise ValueError("Expected complete chunks of 512-channel features")
        if not len(frames):
            return self.last
        w = self.w
        x = (frames - w["center"]) * w["scale"]
        h = self.linear(x, "reduce")
        h -= h.mean(axis=1, keepdims=True)
        h /= np.sqrt((h * h).mean(axis=1, keepdims=True) + 1e-5)
        h = np.maximum(h * w["norm.weight"] + w["norm.bias"], 0)
        history = np.concatenate([self.state, h])
        self.state = history[-MEMORY:].copy()
        tapped = np.concatenate(
            [history[MEMORY - lag : MEMORY - lag + len(h)] for lag in LAGS], axis=1
        )
        features = np.maximum(self.linear(tapped, "mix"), 0)
        peak = float(self.linear(features, "score").max())
        self.last = peak if self.last is None else max(self.last, peak)
        return self.last
