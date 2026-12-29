"""Decode restricted decisions from probabilities. This module never reads prompts."""

from dataclasses import dataclass

import numpy as np
from targets import OPTIONS, WIDTHS

BREAKS = np.cumsum(WIDTHS)[:-1]
SLOTS = ("field", "group", "op", "test", "limit")


def probs(logits):
    a = []
    for x in np.split(logits, BREAKS, axis=-1):
        y = np.exp(x - x.max(axis=-1, keepdims=True))
        a.append(y / y.sum(axis=-1, keepdims=True))
    return a


@dataclass(frozen=True)
class Estimate:
    fields: tuple
    prob: tuple
    support: float

    @property
    def key(self):
        f, g, o, c, v = self.fields
        if None in (f, o, c, v) or (c == "none") != (v == 0):
            return None
        return [f, g, o, c, v]

    @property
    def score(self):
        return min(self.prob)


def estimates(logits):
    arrays = probs(logits)
    idx = np.stack([a.argmax(-1) for a in arrays[:-1]], -1)
    prob = np.stack([a.max(-1) for a in arrays[:-1]], -1)
    return [
        Estimate(
            tuple(a[i] for a, i in zip(OPTIONS[:-1], ix, strict=True)),
            tuple(map(float, p)),
            float(s),
        )
        for ix, p, s in zip(idx, prob, arrays[-1][..., 1], strict=True)
    ]


@dataclass(frozen=True)
class Policy:
    end: float = 0.50
    draft: float = 0.82
    evidence: float = 0.80
    dwell: int = 1
    minimum: float = 0.33
    neutral: float = 0.0
    keep: bool = False


class Decision:
    def __init__(self, policy):
        self.policy = policy
        self.prev = None
        self.stable = 0
        self.n = 0
        self.visible = None

    def accept(self, e, final):
        self.n += 1
        p = self.policy
        key = e.key
        if final:
            # The stream flush adds padding. A small support drop can leave
            # all five predictions unchanged. Hysteresis never substitutes an
            # older key for a changed, missing or inconsistent final estimate.
            keep = p.keep and key and self.visible == key
            end = min(p.end, 0.5) if keep else p.end
            return key if e.support >= end and e.score >= p.minimum else None
        reliable = key and e.score >= p.evidence and e.support >= p.draft
        if key and key[4] == 0 and min(e.prob[3:]) < p.neutral:
            reliable = False
        self.stable = (
            self.stable + 1 if reliable and self.prev == key else int(bool(reliable))
        )
        self.prev = key
        self.visible = key if self.n >= 3 and self.stable >= p.dwell else None
        return self.visible


def summarize(rows, series, policy=Policy()):
    """Development proxy. No latency claim. Full evaluation replays the waveform."""
    hits = early = clean = wrong = false = outside = ooddraft = decline = 0
    slots = np.zeros(5, dtype=np.int64)
    for row, seq in zip(rows, series, strict=True):
        d = Decision(policy)
        pred = [d.accept(e, False) for e in seq[:-1]]
        final = d.accept(seq[-1], True)
        gold = row["target"]
        if gold is None:
            outside += 1
            false += final is not None
            ooddraft += any(k is not None for k in pred)
            continue
        hits += final == gold
        decline += final is None
        wrong_any = any(x and x != gold for x in pred)
        good = bool(pred and pred[-1] == gold and final == gold)
        early += good
        clean += good and not wrong_any
        wrong += wrong_any
        slots += np.array([x == y for x, y in zip(seq[-1].fields, gold, strict=True)])
    return {
        "n": len(rows) - outside,
        "final": hits,
        "beforeFlush": early,
        "clean": clean,
        "wrong": wrong,
        "declined": decline,
        "outside": outside,
        "false": false,
        "outsideDraft": ooddraft,
        "slots": slots.tolist(),
    }


def utility(m):
    return round(
        (m["final"] + 0.50 * m["beforeFlush"] + 0.20 * m["clean"] - 0.35 * m["wrong"])
        / m["n"]
        - (0.45 * m["false"] + 0.08 * m["outsideDraft"]) / m["outside"],
        6,
    )
