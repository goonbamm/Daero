"""A direct acoustic profile with a bounded causal detector of extra constraints."""

import json
from pathlib import Path

from agreement.consensus import HEAD, ConfirmedTurn, Shared, State, gate, proposals
from live import Staged
from scope.local import Local

FOLDER = Path(__file__).resolve().parent / "model"


class CheckedState(State):
    def __init__(self, model):
        super().__init__(model.acoustic, model.rule)
        self.detector = model.detector.stream()

    def advance(self, x):
        a, b = self.left.advance(x), self.right.advance(x)
        risk = self.detector.accept(x)
        if a is None:
            assert b is None and risk is None
            return None
        rule = self.rule
        z, index = proposals(a[None], b[None], rule["mix"], False)
        floor = rule["normalFloor"]
        if self.ending and risk <= rule["relaxAtMost"]:
            floor = rule["relaxedFinal"]
        if risk > rule["rejectAbove"]:
            index[:] = 0
        return gate(z, index, floor)[0]


class Checked(Shared):
    def __init__(self, acoustic):
        rule = json.loads((FOLDER / "config.json").read_text())
        super().__init__(acoustic, rule)
        self.detector = Local(FOLDER / "scope.npz", rule["sha256"])

    def stream(self):
        return CheckedState(self)


class Scope(Staged):
    def __init__(self):
        super().__init__(HEAD)
        self.weights = Checked(self.weights)

    def start(self, engine):
        return ConfirmedTurn(engine, self)
