"""One streaming encoder. Only the B control uses a decoder as a veto."""

from time import perf_counter_ns

from agreement.consensus import ConfirmedTurn, Consensus
from crosscheck.compare import Check, Support


class Meter:
    def __init__(self, decoder):
        self.decoder = decoder
        self.ms = 0.0

    @property
    def text(self):
        return self.decoder.text

    def accept(self, frames):
        start = perf_counter_ns()
        self.decoder.accept(frames)
        self.ms += (perf_counter_ns() - start) / 1e6


class CheckedTurn(ConfirmedTurn):
    def __init__(self, engine, profile):
        super().__init__(engine, profile)
        decoder = Meter(engine.encoder.decoder()) if profile.support else None
        self.pool = Check(profile.weights.acoustic, decoder, profile.support)

    def update(self, frames, final):
        event = super().update(frames, final)
        if self.pool.decoder is not None:
            # The timed head already includes this work. Attribute decoding
            # separately without changing the wall-clock measurement.
            total = self.pool.decoder.ms
            self.head_ms -= total - self.audio.decode_ms
            self.audio.decode_ms = total
        return event


class Crosscheck(Consensus):
    def __init__(self, variant):
        if variant not in ("A", "B"):
            raise ValueError("Unknown final check")
        super().__init__()
        self.variant = variant
        self.support = Support() if variant == "B" else None

    def start(self, engine):
        return CheckedTurn(engine, self)
