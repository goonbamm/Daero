"""Causal NumPy inference for the trained CPU heads. No PyTorch or ASR needed."""

import json
from pathlib import Path

import numpy as np
from common import sha
from guard import Guard
from policy import estimates
from targets import STRIDE, WIDTH, N


def softmax(x, axis=-1):
    y = np.exp(x - x.max(axis=axis, keepdims=True))
    return y / y.sum(axis=axis, keepdims=True)


def sigmoid(x):
    return 1 / (1 + np.exp(-np.clip(x, -50, 50)))


def adjust(x, negative):
    z = x.copy()
    z[..., -2] = 0.0
    z[..., -1] = 0.5 * (x[..., -1] - x[..., -2] - negative)
    return z


def combine(a, b, *, support_only=False):
    if support_only:
        return np.concatenate([a[..., :-2], b[..., -2:]], axis=-1)
    return 0.5 * (a + b)


class Acoustic:
    """One shared Zipformer stream even when an auxiliary head is selected."""

    def __init__(self, folder, config):
        self.base = Weights(folder)
        self.other = Weights(folder / "extra") if config.get("add") else None
        self.support_only = config.get("supportOnly", False)
        self.guard = (
            Guard(folder / "guard.npz", config["guard"])
            if config.get("guard")
            else None
        )

    def stream(self):
        return Predictions(self)


class Predictions:
    def __init__(self, model):
        self.primary = model.base.stream()
        self.other = model.other.stream() if model.other else None
        self.support_only = model.support_only
        self.guard = model.guard.stream() if model.guard else None

    def advance(self, x):
        z = self.primary.advance(x)
        if z is not None:
            if self.other:
                z = combine(z, self.other.advance(x), support_only=self.support_only)
            if self.guard:
                z = adjust(z, self.guard.accept(x))
        return z

    def accept(self, x):
        z = self.advance(x)
        return estimates(z[None])[0] if z is not None else None


class Weights:
    def __init__(self, folder):
        folder = Path(folder)
        card = json.loads((folder / "history.json").read_text())
        path = folder / "weights.npz"
        if card["sha256"] != sha(path.read_bytes()):
            raise ValueError("Head and model card differ")
        self.kind = card["type"]
        with np.load(path, allow_pickle=False) as data:
            self.w = {k: data[k] for k in data.files}
        if self.kind not in ("pool", "slots", "gru", "causal", "channels"):
            raise ValueError("Unknown model")

    def stream(self):
        return State(self)


class State:
    def __init__(self, model):
        self.w = model.w
        self.kind = model.kind
        self.frames = 0
        self.logits = None
        self.prev = np.zeros((1, WIDTH), np.float32)
        if self.kind == "channels":
            self.evidence = np.zeros(WIDTH, np.float32)
            self.avg = np.zeros(WIDTH, np.float32)
            return
        self.total = np.zeros((N, WIDTH), np.float32)
        self.mass = np.zeros((N, 1), np.float32)
        self.avg = np.zeros(WIDTH, np.float32)
        self.hidden = np.zeros(WIDTH, np.float32)
        if self.kind == "causal":
            self.cache = np.empty((2, 4, 384 // STRIDE, WIDTH // 4), np.float32)

    def linear(self, x, prefix):
        return x @ self.w[prefix + ".weight"].T + self.w[prefix + ".bias"]

    def norm(self, x, prefix):
        z = x - x.mean(axis=-1, keepdims=True)
        z /= np.sqrt((z * z).mean(axis=-1, keepdims=True) + 1e-5)
        return z * self.w[prefix + ".weight"] + self.w[prefix + ".bias"]

    def gru(self, x):
        w = self.w
        data = x @ w["memory.weight_ih_l0"].T + w["memory.bias_ih_l0"]
        states = []
        for i, row in enumerate(data):
            other = self.hidden @ w["memory.weight_hh_l0"].T + w["memory.bias_hh_l0"]
            rz = sigmoid(row[: 2 * WIDTH] + other[: 2 * WIDTH])
            candidate = np.tanh(row[2 * WIDTH :] + rz[:WIDTH] * other[2 * WIDTH :])
            self.hidden = candidate + rz[WIDTH:] * (self.hidden - candidate)
            states.append(self.hidden)
        return x + np.stack(states)

    def causal(self, x):
        i = self.frames // STRIDE
        stop = i + len(x)
        if stop > self.cache.shape[2]:
            raise ValueError("Causal context limit exceeded")
        z = self.linear(self.norm(x, "memory.norm"), "memory.qkv")
        q, k, v = z.reshape(len(x), 3, 4, WIDTH // 4).transpose(1, 2, 0, 3)
        self.cache[0, :, i:stop] = k
        self.cache[1, :, i:stop] = v
        k, v = self.cache[:, :, :stop]
        delta = (
            np.arange(stop, dtype=np.float32)[None, :]
            - np.arange(i, stop, dtype=np.float32)[:, None]
        )
        logits = (
            q @ k.transpose(0, 2, 1) * np.float32((WIDTH // 4) ** -0.5)
            + delta * self.w["memory.slope"][:, None, None]
        )
        logits[:, delta > 0] = -np.inf
        h = (softmax(logits) @ v).transpose(1, 0, 2).reshape(len(x), WIDTH)
        y = x + self.linear(h, "memory.skip")
        return y + self.linear(
            np.maximum(0, self.linear(self.norm(y, "memory.norm2"), "memory.up")),
            "memory.down",
        )

    def advance(self, x):
        if x.ndim != 2 or x.shape[1] != 512 or len(x) % 8:
            raise ValueError("Expected complete Zipformer chunks")
        if not len(x):
            return self.logits
        w = self.w
        p = (
            np.maximum(0, self.linear((x - w["center"]) * w["scale"], "project"))
            .reshape(-1, STRIDE, WIDTH)
            .max(1)
        )
        lag = np.concatenate([self.prev, p[:-1]])
        self.prev = p[-1:].copy()
        h = self.norm(
            p + np.maximum(0, self.linear(np.concatenate([lag, p], 1), "local")), "norm"
        )
        if self.kind == "gru":
            h = self.gru(h)
        if self.kind == "causal":
            h = self.causal(h)
        self.frames += len(x)
        if self.kind == "channels":
            n = self.frames // STRIDE
            self.evidence += np.exp(np.clip(self.linear(h, "detectors"), -12, 12)).sum(
                0
            )
            self.avg += h.sum(0)
            pooled = np.concatenate([np.log(self.evidence / n), self.avg / n])
            hidden = np.maximum(0, self.linear(pooled, "readout.0"))
            self.logits = self.linear(hidden, "readout.3")
            return self.logits
        if self.kind == "slots":
            scores = softmax(2 * (self.linear(h, "key") @ w["slots"].T)) + 1e-6
        else:
            scores = np.exp(np.clip(self.linear(h, "score"), -12, 12))
        self.total += scores.T @ h
        self.mass += scores.sum(0)[:, None]
        self.avg += h.sum(0)
        pooled = self.total / self.mass
        context = np.concatenate([pooled.ravel(), self.avg / (self.frames // STRIDE)])
        support = self.linear(
            np.maximum(0, self.linear(context, "support.0")), "support.3"
        )
        self.logits = np.concatenate(
            [*[self.linear(pooled[i], f"out.{i}") for i in range(N - 1)], support]
        )
        return self.logits

    def accept(self, x):
        out = self.advance(x)
        return estimates(out[None])[0] if out is not None else None
