"""Prove packet coverage for all legal lengths and check actual Zipformer output."""

import argparse
from pathlib import Path

import numpy as np
from paths import HERE

# isort: split
from features import blocks, load
from zipstream import BLOCK, RATE, SHIFT, WIDTH, WINDOW, ZipStream, _Utterance


class Witness:
    """Record the real OnlineFbank windows, substituting only the ONNX computation."""

    def __init__(self):
        self.initial = {}
        self.encoder = self
        self.windows = []

    def run(self, outputs, inputs):
        self.windows.append(inputs["x"])
        return [np.zeros((1, 8, WIDTH), dtype=np.float32)]


def exhaust():
    assert (WINDOW, SHIFT, BLOCK, RATE) == (39, 32, 1280, 16000)
    rng = np.random.default_rng(123)
    data = [rng.integers(-5000, 5000, BLOCK, dtype="<i2").tobytes() for _ in range(175)]
    calls = [0, 0]
    for n in range(len(data) + 1):
        logs = []
        for mode in (False, True):
            witness = Witness()
            turn = _Utterance(witness, decode=False)
            for i in range(n):
                y = turn.accept(data[i])
                assert len(y) == (8 if i >= 5 and (i - 5) % 4 == 0 else 0)
            count = len(witness.windows)
            y = turn.finish(compact=mode)
            calls[mode] += len(y) // 8
            assert len(y) == 8 * (len(witness.windows) - count)
            if mode:
                expected = (n + 3) // 4
                assert len(witness.windows) == expected
                assert turn.offset == SHIFT * expected >= 8 * n
                assert turn.offset - 8 * n < SHIFT
            logs.append(witness.windows)
        for regular, short in zip(logs[0][: len(logs[1])], logs[1], strict=True):
            np.testing.assert_array_equal(regular, short)
    print("All 0–175 packet turns, identical windows. Finish calls:", calls)


def check_onnx(directory, path):
    encoder = ZipStream(directory)
    packets = list(blocks(load(path)))
    assert len(packets) >= 8
    for i in range(4):
        data = packets[: len(packets) - i]
        left, right = encoder.stream(), encoder.stream()
        for b in data:
            np.testing.assert_array_equal(left.accept(b), right.accept(b))
        a, b = left.finish(), right.finish(compact=True)
        assert 8 <= len(b) <= len(a)
        np.testing.assert_array_equal(a[: len(b)], b)
        assert right.offset == (len(data) + 3) // 4 * SHIFT
        assert not right.decode_ms
        print("Packets", len(data), "final frames", len(a), len(b))
    # A compact finish must never silently change transcript decoding.
    asr = ZipStream(directory, decode=True).stream()
    try:
        asr.finish(compact=True)
    except ValueError:
        assert not asr.closed
    else:
        raise AssertionError("An ASR path accepted direct-only padding")
    asr.finish()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=f"Stream coverage for {HERE.name}")
    p.add_argument("zipformer", type=Path)
    p.add_argument("example", type=Path)
    a = p.parse_args()
    exhaust()
    check_onnx(a.zipformer, a.example)
