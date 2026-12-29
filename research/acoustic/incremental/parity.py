"""Check online NumPy updates, including splits, against the trained Torch graph."""

import argparse
from pathlib import Path

import numpy as np
from common import DATA, read
from increment import Weights


def check(folder, cache):
    model = Weights(folder)
    maxerr = 0.0
    n = 0
    with np.load(folder / "dev.npz", allow_pickle=False) as ref:
        for r in read(DATA / "dev.jsonl"):
            with np.load(cache / (r["id"] + ".npz"), allow_pickle=False) as f:
                x = f["x"]
                before = int(f["before"])
            s = model.stream()
            assert s.accept(x[:0]) is None
            logs = [s.advance(x[i : i + 8]) for i in range(0, before, 8)]
            logs.append(s.advance(x[before:]))
            gold = ref[r["id"]]
            np.testing.assert_allclose(logs, gold, atol=3e-4, rtol=1e-4)
            n += len(logs)
            maxerr = max(maxerr, float(abs(np.array(logs) - gold).max()))
            prefix = model.stream()
            for j in range(0, before, 16):
                last = min(j + 16, before)
                np.testing.assert_allclose(
                    prefix.advance(x[j:last]), logs[last // 8 - 1], atol=3e-4, rtol=1e-4
                )
            np.testing.assert_allclose(
                model.stream().advance(x), logs[-1], atol=3e-4, rtol=1e-4
            )
    return {"kind": model.kind, "events": n, "maxError": maxerr}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("cache", type=Path)
    p.add_argument("models", type=Path, nargs="+")
    a = p.parse_args()
    for d in a.models:
        print(check(d, a.cache), flush=True)
