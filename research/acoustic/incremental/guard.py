"""Optional constant-memory rejection detector. All inputs are acoustic frames."""

import numpy as np
from common import sha


class Guard:
    def __init__(self, path, digest):
        if sha(path.read_bytes()) != digest:
            raise ValueError("Inconsistent guard checkpoint")
        with np.load(path, allow_pickle=False) as d:
            self.w = {k: d[k] for k in d.files}

    def stream(self):
        return Scan(self.w)


class Scan:
    def __init__(self, w):
        self.w = w
        d = w["norm.weight"].size
        self.context = np.zeros((3, d), np.float32)
        self.maximum = np.full(d, -np.inf, np.float32)
        self.total = np.zeros(d, np.float32)
        self.hits = np.full(w["hit.bias"].size, -np.inf, np.float32)
        self.steps = 0
        self.last = None

    def linear(self, x, key):
        return x @ self.w[key + ".weight"].T + self.w[key + ".bias"]

    def accept(self, x):
        if x.ndim != 2 or x.shape[1] != 512 or len(x) % 8:
            raise ValueError("Complete encoder chunks required")
        if len(x) == 0:
            return self.last
        w = self.w
        p = (x.reshape(-1, 2, 512).mean(1) - w["center"]) * w["scale"]
        z = self.linear(p, "reduce")
        z -= z.mean(1, keepdims=True)
        z /= np.sqrt((z * z).mean(1, keepdims=True) + 1e-5)
        h = np.maximum(0, z * w["norm.weight"] + w["norm.bias"])
        joined = np.concatenate([self.context, h])
        self.context = joined[-3:].copy()
        features = np.concatenate([joined[:-3], joined[2:-1], h], axis=1)
        latent = np.maximum(0, self.linear(features, "local")) + 0.4 * h
        self.steps += len(h)
        self.total += latent.sum(0)
        self.maximum = np.maximum(self.maximum, latent.max(0))
        self.hits = np.maximum(self.hits, self.linear(latent, "hit").max(0))
        summary = np.concatenate([self.maximum, self.total / self.steps, self.hits])
        self.last = float(
            self.linear(np.maximum(0, self.linear(summary, "final.0")), "final.3")[0]
        )
        return self.last


def check(folder, cache):
    import json

    from common import DATA, read

    guard = Guard(
        folder / "guard.npz",
        json.loads((folder / "history.json").read_text())["sha256"],
    )
    n = 0
    error = 0.0
    with np.load(folder / "dev.npz", allow_pickle=False) as target:
        for r in read(DATA / "dev.jsonl"):
            key = r["id"]
            with np.load(cache / (key + ".npz"), allow_pickle=False) as t:
                x = t["x"]
                end = int(t["before"])
            s = guard.stream()
            assert s.accept(x[:0]) is None
            scores = [s.accept(x[i : i + 8]) for i in range(0, end, 8)] + [
                s.accept(x[end:])
            ]
            n += len(scores)
            error = max(error, float(abs(np.array(scores) - target[key]).max()))
            np.testing.assert_allclose(scores, target[key], atol=2e-4, rtol=1e-4)
            np.testing.assert_allclose(
                guard.stream().accept(x), target[key][-1], atol=2e-4, rtol=1e-4
            )
    print("guard", n, error)


if __name__ == "__main__":
    import argparse
    from pathlib import Path

    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path)
    p.add_argument("cache", type=Path)
    a = p.parse_args()
    check(a.folder, a.cache)
