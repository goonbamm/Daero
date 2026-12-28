"""Optional streaming transducer. A fresh hypothesis replaces its predecessor."""
from collections import deque
from pathlib import Path

RATE = 16000


def files(directory: Path):
    def file(kind):
        found = sorted(directory.glob(kind + "*.int8.onnx"))
        if len(found) != 1:
            raise ValueError("Expected one int8 " + kind + " ONNX graph")
        return str(found[0])

    if not (directory / "tokens.txt").is_file():
        raise ValueError("Missing tokens.txt")
    return dict(tokens=str(directory / "tokens.txt"), encoder=file("encoder"),
                decoder=file("decoder"), joiner=file("joiner"), num_threads=1)


def load(directory: Path):
    import sherpa_onnx
    return sherpa_onnx.OnlineRecognizer.from_transducer(
        **files(directory), sample_rate=RATE, enable_endpoint_detection=True,
        rule1_min_trailing_silence=2.4, rule2_min_trailing_silence=1.15,
        rule3_min_utterance_length=20.0,
    )


def reviewer(directory: Path, *, operators=False):
    from threading import Lock
    import numpy as np
    import sherpa_onnx

    config = files(directory)
    if operators:
        # A small prior on question words and operations. No user-specific
        # field names, values, numbers or example sentences in this list.
        config.update(decoding_method="modified_beam_search", max_active_paths=6,
                      hotwords_score=2.0,
                      hotwords_file=str(Path(__file__).with_name("operators.txt")))
    model = sherpa_onnx.OfflineRecognizer.from_transducer(**config)
    lock = Lock()

    def recognize(pcm):
        with lock:
            samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
            stream = model.create_stream()
            stream.accept_waveform(RATE, samples)
            model.decode_stream(stream)
            return stream.result.text.strip()

    if operators:
        recognize.on_pause = True
        recognize.max_age = 8
    return recognize


class Endpoint:
    """The model's boundary can lag behind the latest audio. Hold a
    boundary that coincides with renewed speech. The cap prevents
    background noise alone from indefinitely keeping the mic on.
    Units are 80 ms microphone blocks."""

    def __init__(self, min_silence=4, cap=9, active_cap=None):
        self.min_silence, self.cap = min_silence, cap
        self.active_cap = cap if active_cap is None else active_cap
        self.levels = deque(maxlen=cap)
        self.quiet = self.wait = self.grace = 0

    def confirm(self, boundary, speech, rms=0.):
        self.levels.append(rms)
        self.quiet = 0 if speech else self.quiet + 1
        self.wait = self.wait + 1 if boundary else 0
        if not boundary:
            self.grace = 0
            return False
        if self.wait < self.cap and self.quiet < self.min_silence:
            return False
        # A stalled transducer can flag an endpoint for seconds while
        # syllables are arriving. Allow a longer grace only for a changing
        # envelope. A steady hum or a single impulse is insufficient.
        if self.cap <= self.wait < self.active_cap and self.quiet < self.min_silence + 2:
            high = max(self.levels)
            if (high >= .012 and high > 2.5 * min(self.levels) and
                    sum(v >= high / 3 for v in self.levels) >= 3):
                self.grace = 4
            if self.grace:
                self.grace -= 1
                return False
        self.quiet = self.wait = self.grace = 0
        self.levels.clear()
        return True


class Stream:
    def __init__(self, model):
        self.model = model
        self.stream = model.create_stream()
        # A short pause can align with a stale boundary. An ordinary end
        # already contains enough silence to pass on the first flag.
        self.endpoint = Endpoint(min_silence=11, cap=16, active_cap=96)

    def decode(self, block):
        import numpy as np

        # On an explicit stop, flush the encoder's lookahead. None of this
        # synthetic silence is included in reported speech duration or ASR
        # input sent to a second pass.
        samples = (np.zeros(RATE // 2, dtype=np.float32) if block is None else
                   np.frombuffer(block, dtype="<i2").astype(np.float32) / 32768)
        self.stream.accept_waveform(RATE, samples)
        if block is None:
            self.stream.input_finished()
        while self.model.is_ready(self.stream):
            self.model.decode_stream(self.stream)
        text = self.model.get_result(self.stream).strip()
        peak = float(np.max(np.abs(samples)))
        rms = float(np.sqrt(np.mean(samples ** 2)))
        end = block is None or self.endpoint.confirm(
            self.model.is_endpoint(self.stream), peak > .01, rms)
        if end and block is not None:
            self.model.reset(self.stream)
        return end, text
