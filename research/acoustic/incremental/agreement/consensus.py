"""One encoder stream, two frozen predictors and one program-level evidence check."""

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from increment import combine
from live import Staged, StagedTurn
from policy import BREAKS, estimates, probs

ROOT = Path(__file__).resolve().parent
HEAD = ROOT.parent / "context/model"


@dataclass(frozen=True)
class Rule:
    mix: float
    draft: float
    final: float
    core: bool = False

    def __post_init__(self):
        if not (0 <= self.mix <= 1 and 0 <= self.final <= self.draft <= 1):
            raise ValueError("Invalid agreement rule")


def proposals(a, b, mix, core):
    """Return candidate logits and a heuristic evidence index for each decision.

    The product is deliberately uncalibrated. The two heads see the same
    encoder states. The GRU alone still supplies the support logits.
    """
    z = combine((1 - mix) * a + mix * b, b, support_only=True)
    left, right = probs(a), probs(b)
    label = [s.argmax(axis=-1) for s in np.split(z, BREAKS, axis=-1)[:-1]]
    rows = np.arange(len(a))
    evidence = np.stack(
        [np.sqrt(left[i][rows, k] * right[i][rows, k]) for i, k in enumerate(label)]
    )
    index = evidence.prod(axis=0)
    if core:
        index *= (evidence[0] * evidence[2]) ** 2
    return z, index


def gate(z, index, floor):
    out = z.copy()
    out[index < floor, -2:] = (0.0, -60.0)
    return out


class Shared:
    def __init__(self, acoustic, rule):
        if (
            acoustic.guard
            or not acoustic.support_only
            or acoustic.other is None
            or acoustic.base.kind != "channels"
            or acoustic.other.kind != "gru"
        ):
            raise ValueError("Expected the frozen channel and GRU pair")
        self.acoustic = acoustic
        self.rule = rule

    def stream(self):
        return State(self.acoustic, self.rule)


class State:
    def __init__(self, model, rule):
        self.left = model.base.stream()
        self.right = model.other.stream()
        self.rule = rule
        self.ending = False

    def advance(self, x):
        a, b = self.left.advance(x), self.right.advance(x)
        if a is None:
            assert b is None
            return None
        r = self.rule
        z, index = proposals(a[None], b[None], r.mix, r.core)
        return gate(z, index, r.final if self.ending else r.draft)[0]

    def accept(self, x):
        z = self.advance(x)
        return estimates(z[None])[0] if z is not None else None


class ConfirmedTurn(StagedTurn):
    def finish(self):
        self.pool.ending = True
        return self.update(self.audio.finish(compact=True), True)


class Consensus(Staged):
    def __init__(self, rule=None):
        super().__init__(HEAD)
        if rule is None:
            rule = Rule(**json.loads((ROOT / "policy.json").read_text()))
        self.weights = Shared(self.weights, rule)

    def start(self, engine):
        return ConfirmedTurn(engine, self)
