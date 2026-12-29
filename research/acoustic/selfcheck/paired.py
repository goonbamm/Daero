"""Score three interpretations of a single live signal without keeping the waveform.

Optional local comparison only. The normal direct path never invokes this class.
"""

import numpy as np
from agreement.consensus import Consensus
from scope.scope_model import Scope


class Paired:
    def __init__(self, model):
        if not isinstance(model, Scope):
            raise TypeError("The comparison uses the published scope profile")
        self.current = model
        self.previous = Consensus()

    def start(self, engine):
        return PairTurn(engine, self)


class PairTurn:
    def __init__(self, engine, models):
        self.text = engine.start("text")
        self.current = models.current.start(engine)
        self.previous = models.previous.start(engine)
        self.n = self.active = self.frames = 0

    def accept(self, block):
        # Only the ASR stream calls the shared Zipformer. Both acoustic
        # predictors read its encoder output without seeing any decoded text.
        frames = self.text.audio.accept(block)
        self.n += 1
        self.active += int(
            np.max(np.abs(np.frombuffer(block, "<i2").astype(np.int32))) >= 164
        )
        if not len(frames):
            return None
        self.frames += len(frames)
        return self._step(frames, frames, False)

    def finish(self):
        frames = self.text.audio.finish()
        # The common prefix is the compact direct-only flush. See
        # incremental/agreement/check_finish.py for every possible packet count.
        keep = 8 * ((self.n + 3) // 4) - self.frames
        if not (0 <= keep <= len(frames) and len(frames) - keep in (0, 8)):
            raise ValueError("Unexpected Zipformer finish")
        return self._step(frames, frames[:keep], True)

    def _step(self, full, compact, final):
        self.text.ms = self.n * 80
        text = self.text.update(full, final)
        for left in (self.current, self.previous):
            left.ms = self.text.ms
            left.active = self.active
            left.pool.ending = final
        current = self.current.update(compact, final)
        older = self.previous.update(compact, final)
        assert current["transcript"] is None and older["transcript"] is None
        # Only the main app is rendered. No transcript, ASR partials or
        # recording are returned to the UI. The task labels stay in the browser.
        if final:
            current["comparison"] = {
                "previous": older["source"],
                "text": text["source"],
                "other": bool(text.get("other")),
            }
        return current
