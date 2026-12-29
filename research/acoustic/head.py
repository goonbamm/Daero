"""Six acoustic queries pooled over the observed frames, in constant stream state."""

import numpy as np
from corpus import FIELDS, OPS, TESTS, LEVELS, SIZES

CHOICES = [FIELDS, [False, True], OPS, TESTS, LEVELS, [False, True]]
WIDTHS = SIZES + [2]
QUERY = len(WIDTHS)


def labels(key):
    if not key:
        return [-1] * 5 + [0]
    return [options.index(v) for options, v in zip(CHOICES, key + [True], strict=True)]


def plan(logits, final):
    def softmax(x):
        p = np.exp(x - x.max())
        return p / p.sum()

    parts = np.split(logits, np.cumsum(WIDTHS)[:-1])
    probs = [softmax(x) for x in parts]
    supported = float(probs[-1][1])
    ids = [int(x.argmax()) for x in probs[:5]]
    # Select a valid predicate. Threshold 0 exists only for unfiltered data.
    bounds = [(0, 0), (1, 1), (1, 2), (2, 1), (2, 2)]
    i, j = max(bounds, key=lambda p: parts[3][p[0]] + parts[4][p[1]])
    ids[3:] = [i, j]
    score = min(supported, *(float(probs[n][i]) for n, i in enumerate(ids)))
    key = [CHOICES[n][i] for n, i in enumerate(ids)]
    return (key if supported >= 0.50 and (final or score >= 0.55) else None), score


class Head:
    def __init__(self, path):
        with np.load(path, allow_pickle=False) as data:
            self.w = {k: data[k] for k in data.files}
        self.d = self.w["project.weight"].shape[0]

    def stream(self):
        return Pool(self)


class Pool:
    def __init__(self, model):
        self.w = model.w
        self.total = np.zeros((QUERY, model.d), np.float32)
        self.mass = np.zeros((QUERY, 1), np.float32)
        self.peak = np.full((QUERY, 1), -np.inf, dtype=np.float32)
        self.frames = 0
        self.logits = None

    def accept(self, frames, final=False):
        if len(frames):
            w = self.w
            z = (frames - w["center"]) * w["scale"]
            x = np.maximum(0, z @ w["project.weight"].T + w["project.bias"])
            # Splitting a stream at any encoder-update boundary leaves the
            # normalized weighted sum invariant. No prefix buffer or replay.
            att = w["query.weight"] @ x.T
            top = np.maximum(self.peak, att.max(axis=1, keepdims=True))
            factor = np.exp(self.peak - top)
            coeff = np.exp(att - top)
            self.total = self.total * factor + coeff @ x
            self.mass = self.mass * factor + coeff.sum(axis=1, keepdims=True)
            self.peak = top
            self.frames += len(frames)
            pooled = self.total / self.mass
            self.logits = np.concatenate(
                [
                    w[f"out.{n}.weight"] @ v + w[f"out.{n}.bias"]
                    for n, v in enumerate(pooled)
                ]
            )
        if self.logits is None or (self.frames < 24 and not final):
            return None, 0.0
        return plan(self.logits, final)
