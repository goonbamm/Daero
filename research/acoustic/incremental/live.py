"""Serve the selected incremental head through the existing safe relation compiler."""

import json
from dataclasses import dataclass
from pathlib import Path
from time import perf_counter_ns

from common import HERE, sha
from increment import Acoustic
from lexical import Blend, Joint, Reader
from policy import Decision, Policy
from stream import Turn


@dataclass(frozen=True)
class Settings:
    policy: Policy
    field: float = 0.95
    team: float = 0.94
    op: float = 0.95
    predicate: float = 0.94


class Partial:
    """Expose only confident cues. Never fabricate a field, a zero cut or a default sum."""

    def __init__(self, settings):
        self.settings = settings
        self.previous = {}
        self.steps = 0

    def accept(self, e):
        self.steps += 1
        f, g, o, c, v = e.fields
        p = e.prob
        s = self.settings
        now = {}
        if f and p[0] >= s.field:
            now["field"] = f
        if g and p[1] >= s.team:
            now["team"] = True
        if o and p[2] >= s.op:
            now["op"] = o
        if c in ("ge", "gt") and v and min(p[3], p[4]) >= s.predicate:
            now["filter"] = [c, v]
        confirmed = {k: v for k, v in now.items() if self.previous.get(k) == v}
        self.previous = now
        return confirmed if self.steps >= 2 else {}


class Staged:
    def __init__(self, folder=HERE / "model", *, mode="staged", settings=None):
        folder = Path(folder)
        if mode not in ("staged", "lexical", "joint"):
            raise ValueError("Unknown mode")
        cfg = folder / "config.json"
        config = json.loads(cfg.read_text()) if cfg.exists() else {}
        self.settings = settings or Settings(Policy(**config.get(mode, {})))
        self.decode = mode != "staged"
        acoustic = Acoustic(folder, config) if mode != "lexical" else None
        if self.decode:
            if sha((folder / "lexical.npz").read_bytes()) != config["lexicalSHA256"]:
                raise ValueError("Transcript classifier and configuration differ")
            self.weights = Joint(
                acoustic, Reader(folder), Blend(**config.get("blend", {}))
            )
        else:
            self.weights = acoustic

    def start(self, engine):
        return StagedTurn(engine, self)


class StagedTurn(Turn):
    """Turn.accept and .finish enforce the same input and stop contract on every path."""

    def __init__(self, engine, models):
        self.engine = engine
        self.decode = models.decode
        self.audio = engine.encoder.stream(decode=self.decode)
        self.pool = models.weights.stream()
        self.guard = Decision(models.settings.policy)
        self.partial = Partial(models.settings)
        self.last = None
        self.app = {"source": None, "slots": None}
        self.ms = self.active = 0
        self.head_ms = self.plan_ms = 0.0

    def update(self, frames, final):
        start = perf_counter_ns()
        e = (
            self.pool.accept(frames, self.audio.text)
            if self.decode
            else self.pool.accept(frames)
        )
        key = None
        partial = {}
        if e is not None and self.active >= 3:
            key = self.guard.accept(e, final)
            cues = self.partial.accept(e)
            if key is None and not final:
                partial = cues
        self.head_ms += (perf_counter_ns() - start) / 1e6
        if key != self.last:
            start = perf_counter_ns()
            self.app = (
                self.engine.call(mode="direct", key=key, final=final)
                if key
                else {"source": None, "slots": None}
            )
            self.last = key
            self.plan_ms += (perf_counter_ns() - start) / 1e6
        return dict(
            **self.app,
            partial=partial,
            prediction=key,
            transcript=self.audio.text if self.decode else None,
            confidence=e.support if e else 0.0,
            audioMs=self.ms,
            final=final,
        )
