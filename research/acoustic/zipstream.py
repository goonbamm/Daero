"""Single-utterance streaming Korean Zipformer. No downloads, endpointing or lookahead padding before finish()."""

from pathlib import Path
from time import perf_counter_ns

import kaldi_native_fbank as knf
import numpy as np
import onnxruntime as ort

ort.disable_telemetry_events()
RATE = 16_000
BLOCK = 1_280
WIDTH = 512
WINDOW = 39
SHIFT = 32
FLUSH = RATE // 2


def _graph(directory, name):
    paths = sorted(directory.glob(name + "*.int8.onnx"))
    if len(paths) != 1:
        raise ValueError(f"Expected exactly one {name}*.int8.onnx")
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = opts.inter_op_num_threads = 1
    return ort.InferenceSession(str(paths[0]), opts, providers=["CPUExecutionProvider"])


def _fbank():
    opts = knf.FbankOptions()
    opts.frame_opts.samp_freq = RATE
    opts.frame_opts.dither = 0
    opts.frame_opts.snip_edges = False
    opts.mel_opts.num_bins = 80
    opts.mel_opts.high_freq = -400
    return knf.OnlineFbank(opts)


class ZipStream:
    """Shared frozen sessions. The default path opens only the encoder graph."""

    def __init__(self, model_dir, decode=False):
        directory = Path(model_dir)
        self.encoder = _graph(directory, "encoder")
        meta = self.encoder.get_modelmeta().custom_metadata_map
        if (meta.get("model_type"), meta.get("T"), meta.get("decode_chunk_len")) != (
            "zipformer",
            str(WINDOW),
            str(SHIFT),
        ):
            raise ValueError("Expected the Korean 2024-06-16 streaming Zipformer")
        data, *state = self.encoder.get_inputs()
        out, *new = self.encoder.get_outputs()
        if (
            data.name != "x"
            or data.shape[1:] != [WINDOW, 80]
            or out.name != "encoder_out"
            or out.shape[-1] != WIDTH
            or [s.name for s in new] != ["new_" + s.name for s in state]
        ):
            raise ValueError("Unexpected encoder signature")
        types = {"tensor(float)": np.float32, "tensor(int64)": np.int64}
        self.initial = {
            v.name: np.zeros(
                [1 if n == "N" else n for n in v.shape], dtype=types[v.type]
            )
            for v in state
        }
        self.decode = decode
        if decode:
            self.predictor = _graph(directory, "decoder")
            self.joiner = _graph(directory, "joiner")
            rows = (directory / "tokens.txt").read_text(encoding="utf-8").splitlines()
            self.terms = {
                int(k): v.replace("▁", " ") for v, k in (s.rsplit(" ", 1) for s in rows)
            }
            if (
                self.predictor.get_modelmeta().custom_metadata_map.get("context_size")
                != "2"
                or len(self.terms) != self.joiner.get_outputs()[0].shape[-1]
                or self.terms.get(0) != "<blk>"
                or self.terms.get(2) != "<unk>"
            ):
                raise ValueError("Unexpected decoder or symbol table")

    def stream(self, *, decode=None):
        return _Utterance(self, self.decode if decode is None else decode)

    def decoder(self):
        if not self.decode:
            raise ValueError("Construct ZipStream with decode=True to replay frames")
        return _Greedy(self)


class _Greedy:
    """One token at most per encoder frame. State is private to an utterance."""

    def __init__(self, model):
        self.model = model
        self.ids = np.array([[-1, 0]], dtype=np.int64)
        self.context = None
        self.pieces = []
        self.text = ""

    def accept(self, frames):
        if frames.ndim != 2 or frames.shape[1] != WIDTH:
            raise ValueError("Expected [T, 512] encoder output")
        before = len(self.pieces)
        for frame in frames:
            if self.context is None:
                self.context = self.model.predictor.run(None, {"y": self.ids})[0]
            inputs = {"encoder_out": frame[None], "decoder_out": self.context}
            scores = self.model.joiner.run(None, inputs)[0]
            token = int(scores.argmax())
            if token not in (0, 2):
                self.ids[0] = (self.ids[0, 1], token)
                self.context = None
                self.pieces.append(self.model.terms[token])
        if len(self.pieces) != before:
            self.text = "".join(self.pieces).strip()
        return self.text


class _Utterance:
    def __init__(self, model, decode):
        self.model = model
        self.bank = _fbank()
        self.offset = 0
        self.cache = (
            model.initial.copy()
        )  # ORT writes new outputs, never mutates inputs
        self.recognizer = model.decoder() if decode else None
        self.text = ""
        self.closed = False
        self.encoder_ms = 0.0
        self.decode_ms = 0.0

    def accept(self, pcm):
        if self.closed:
            raise RuntimeError("Stream already finished")
        if not isinstance(pcm, (bytes, bytearray, memoryview)) or len(pcm) != 2 * BLOCK:
            raise ValueError("Expected 80 ms of mono 16 kHz PCM16 little-endian bytes")
        return self._run(pcm)

    def finish(self, *, compact=False):
        if self.closed:
            raise RuntimeError("Stream already finished")
        if compact and self.recognizer is not None:
            raise ValueError("Compact finish is for direct prediction only")
        self.closed = True
        # Each packet has 8 filterbank frames. Adding one 32-frame stride
        # produces exactly ceil(packets / 4) advances in total, including
        # every real sample and no additional output stride of silence.
        return self._run(None, flush=SHIFT * (RATE // 100) if compact else FLUSH)

    def _run(self, pcm, *, flush=FLUSH):
        start = perf_counter_ns()
        samples = (
            np.zeros(flush, dtype=np.float32)
            if pcm is None
            else np.frombuffer(pcm, "<i2").astype(np.float32) / 32768
        )
        self.bank.accept_waveform(RATE, samples)
        if pcm is None:
            self.bank.input_finished()
        chunks = []
        # Sherpa's online transducer checks '<', not '<='. Do not peek at
        # right context or decode a padded window on an interim update.
        while self.offset + WINDOW < self.bank.num_frames_ready:
            x = np.stack([self.bank.get_frame(self.offset + i) for i in range(WINDOW)])
            encoded, *new = self.model.encoder.run(None, {"x": x[None], **self.cache})
            self.cache = dict(zip(self.cache, new, strict=True))
            self.offset += SHIFT
            self.bank.pop(SHIFT)
            chunks.append(encoded[0])
        if not chunks:
            frames = np.empty((0, WIDTH), dtype=np.float32)
        elif len(chunks) == 1:
            frames = chunks[0]
        else:
            frames = np.concatenate(chunks)
        end = perf_counter_ns()
        self.encoder_ms += (end - start) / 1e6
        if self.recognizer is not None and len(frames):
            self.text = self.recognizer.accept(frames)
            self.decode_ms += (perf_counter_ns() - end) / 1e6
        return frames
