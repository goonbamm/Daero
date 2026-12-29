"""Data-matched transcript control and late fusion. No decoding in acoustic-only mode."""

import re
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from policy import estimates


def grams(text):
    s = re.sub(r"[^가-힣0-9]", "", text)
    s = s.replace("20", "이십").replace("10", "십")
    return {s[i : i + k] for k in (1, 2, 3, 4) for i in range(len(s) - k + 1)}


class Reader:
    def __init__(self, folder):
        with np.load(Path(folder) / "lexical.npz", allow_pickle=False) as f:
            self.vocab = {word: i for i, word in enumerate(f["vocab"])}
            self.weight = f["weight"]
            self.bias = f["bias"]

    def logits(self, text):
        keys = sorted(self.vocab[k] for k in grams(text) if k in self.vocab)
        return self.bias + self.weight[keys].sum(0)


@dataclass(frozen=True)
class Blend:
    weight: float = 0.20
    support: float = 0.45


def fuse(acoustic, text, blend):
    if acoustic is None:
        return text
    if text is None:
        return acoustic
    result = (1 - blend.weight) * acoustic + blend.weight * text
    result[..., -2:] = (1 - blend.support) * acoustic[..., -2:] + blend.support * text[
        ..., -2:
    ]
    return result


class Joint:
    def __init__(self, model, reader, blend):
        self.model = model
        self.reader = reader
        self.blend = blend

    def stream(self):
        return JointState(
            self.model.stream() if self.model else None, self.reader, self.blend
        )


class JointState:
    def __init__(self, acoustic, reader, blend):
        self.acoustic = acoustic
        self.reader = reader
        self.blend = blend

    def advance(self, x, text):
        a = self.acoustic.advance(x) if self.acoustic else None
        b = self.reader.logits(text)
        return fuse(a, b, self.blend)

    def accept(self, x, text):
        return estimates(self.advance(x, text)[None])[0]
