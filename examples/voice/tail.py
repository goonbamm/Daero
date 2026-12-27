"""Optional previews of the latest syllables on a Korean streaming Zipformer.

Advance a second greedy decoder on complete feature windows. Pad a private
copy of the latest incomplete window with silence and discard the resulting
state. The actual recognizer receives only the original audio.
"""
from pathlib import Path

import numpy as np

from zipformer import files, RATE


def projections(directory: Path, model):
    import onnxruntime as ort
    ort.disable_telemetry_events()
    graphs = files(directory)
    options = ort.SessionOptions()
    options.intra_op_num_threads = options.inter_op_num_threads = 1

    def session(name):
        return ort.InferenceSession(graphs[name], options, providers=["CPUExecutionProvider"])

    encoder, decoder, joiner = map(session, ("encoder", "decoder", "joiner"))
    info = encoder.get_modelmeta().custom_metadata_map
    if (info.get("model_type"), info.get("T"), info.get("decode_chunk_len"),
            decoder.get_modelmeta().custom_metadata_map.get("context_size")) != (
            "zipformer", "39", "32", "2"):
        raise ValueError("Tail previews need the supported Korean Zipformer with 39/32 frames")
    initial = {
        v.name: np.zeros([1 if n == "N" else n for n in v.shape],
                         dtype=np.int64 if v.type == "tensor(int64)" else np.float32)
        for v in encoder.get_inputs()[1:]
    }
    vocabulary = Path(graphs["tokens"]).read_text(encoding="utf8").splitlines()
    terms = {int(i): word for word, i in (row.rsplit(" ", 1) for row in vocabulary)}
    if terms.get(0) != "<blk>" or terms.get(2) != "<unk>":
        raise ValueError("Unexpected token table")

    def decode(window, state):
        cache, ids, context = state
        output, *new = encoder.run(None, {"x": window[None], **cache})
        for frame in output[0]:
            if context is None:
                context = decoder.run(None, {"y": np.array([ids[-2:]], np.int64)})[0]
            scores = joiner.run(None, {"decoder_out": context, "encoder_out": frame[None]})[0]
            token = int(np.argmax(scores))
            if token not in (0, 2):
                ids += (token,)
                context = None
        return dict(zip(cache, new)), ids, context

    def start():
        stream = model.create_stream()
        def extract(data, offset, count):
            floats = np.frombuffer(data, "<i2").astype(np.float32) / 32768
            stream.accept_waveform(RATE, floats)
            values = stream.get_frames(offset, count)
            return np.asarray(values, np.float32).reshape(count, 80)
        return Projection(extract, decode, (initial, (-1, 0), None), terms)

    return start


class Projection:
    def __init__(self, extract, decode, state, terms):
        self.extract = extract
        self.decode = decode
        self.state = state
        self.terms = terms
        self.index = 0
        self.received = 0

    def __call__(self, pcm):
        if len(pcm) <= self.received or len(pcm) % 2560 or len(pcm) > 80 * 2560:
            raise ValueError("Expected increasing 80 ms blocks, up to 6.4 seconds")
        # At 10 ms frame shift, omit two frames whose right context
        # may still be incomplete. Read only the frames we need.
        end = len(pcm) // 320 - 2
        frames = self.extract(pcm[self.received:], self.index, end - self.index)
        self.received = len(pcm)
        while len(frames) >= 39:
            self.state = self.decode(frames[:39], self.state)
            self.index += 32
            frames = frames[32:]
        # Retain the 7 frames of overlap in the second branch window.
        padded = np.full((71, 80), np.log(np.finfo(np.float32).eps), dtype=np.float32)
        padded[:len(frames)] = frames
        past = self.decode(padded[:39], self.state)
        _, ids, _ = self.decode(padded[32:], past)
        return "".join(self.terms[i] for i in ids[2:]).replace("▁", " ").strip()
