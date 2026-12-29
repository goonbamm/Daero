"""Cross-check the packaged model and the cached training graph before blind writing."""

import argparse
import json
from pathlib import Path

import numpy as np
from common import DATA, read

# isort: split
from calibrate import load, table, timings
from cues import preview
from increment import adjust, combine
from lexical import Blend, fuse
from live import Staged
from policy import estimates


def check(model, work):
    meta = json.loads((model / "config.json").read_text())
    selected = json.loads((work / "configs.json").read_text())
    records = {r["id"]: r for r in read(work / "decoded.jsonl")}
    rows = read(DATA / "dev.jsonl")
    limits = timings(rows, work / "cache")
    info = {}
    for mode, label in (
        ("staged", meta["acoustic"]),
        ("lexical", "lexical"),
        ("joint", meta["combination"]),
    ):
        summary = next(r for r in selected if r["name"] == label)
        primary = next(r for r in selected if r["name"] == meta["acoustic"])
        raw = load(rows, work / primary["base"])
        if primary["guard"]:
            raw = [
                adjust(a, b)
                for a, b in zip(raw, load(rows, work / primary["guard"]), strict=True)
            ]
        if primary["add"]:
            raw = [
                combine(a, b)
                for a, b in zip(raw, load(rows, work / primary["add"]), strict=True)
            ]
        if mode != "staged":
            transcripts = load(rows, work / "full/lexical")
            raw = (
                transcripts
                if mode == "lexical"
                else [
                    fuse(a, b, Blend(**meta["blend"]))
                    for a, b in zip(raw, transcripts, strict=True)
                ]
            )
        model_path = Staged(model, mode=mode)
        n = 0
        error = 0.0
        series = []
        for row, expected in zip(rows, raw, strict=True):
            r = row["id"]
            with np.load(work / "cache" / (r + ".npz"), allow_pickle=False) as f:
                assert str(f["sha256"]) == records[r]["hash"]
                x, nframes = f["x"], int(f["before"])
            chunks = [x[i : i + 8] for i in range(0, nframes, 8)] + [x[nframes:]]
            s = model_path.weights.stream()
            if mode == "staged":
                step = np.stack([s.advance(c) for c in chunks])
            else:
                step = np.stack(
                    [
                        s.advance(c, t)
                        for c, t in zip(chunks, records[r]["text"], strict=True)
                    ]
                )
            np.testing.assert_allclose(step, expected, atol=3e-4, rtol=1e-4)
            n += len(step)
            error = max(error, float(np.abs(step - expected).max()))
            series.append(estimates(step))
        m = table(rows, series, limits, model_path.settings.policy)
        assert m == summary["metrics"], (mode, m, summary["metrics"])
        info[mode] = {
            "label": label,
            "events": n,
            "logitMaxError": error,
            "metrics": m,
            "partial": preview(rows, series, limits, model_path.settings),
        }
        print(label, n, error, info[mode]["partial"], flush=True)
    return info


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("work", type=Path)
    p.add_argument("out", type=Path)
    a = p.parse_args()
    a.out.write_text(json.dumps(check(a.model, a.work), indent=2) + "\n")
