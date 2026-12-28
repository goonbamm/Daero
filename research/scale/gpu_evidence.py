"""Verify downloaded Kaggle outputs offline. Export only metrics and file digests.

Usage: python3 research/scale/gpu_evidence.py --steps 1 PATH_TO_OUTPUT
Use --steps 20 or --steps 4688 for the four-condition bundle.
"""

import argparse
import json
import math
from pathlib import Path

from pack import ROOT, SOURCES, TRAINER, digest

SMOKE = "0268dd4b88f269e4608d5a9530efbdb3b2b15a4cf63a8ac49a756c68d3559b7d"
REFERENCE = "4a716dbf3b220e5a793f1369e688de5e5c9f6638645a763a754f0776599f47aa"
PROFILES = {"228k": (32, 2, 228428), "2m": (264, 4, 1989772), "10m": (624, 8, 10050892)}
ARMS = (("228k", 32768), ("228k", 300000), ("2m", 300000), ("10m", 300000))
BASE = Path(__file__).resolve().parent
BUDGET_SECONDS = (600, 300, 900, 3300)


def clean_report(report, steps, size, count):
    r = report
    width, heads, n = PROFILES[size]
    if not __debug__:
        raise RuntimeError("Enable evidence checks")
    assert steps in (1, 20, 4688)
    assert (size, count) == ("228k", 32) if steps == 1 else (size, count) in ARMS
    assert r["device"] == "cuda" and r["gpu"] and r["cuda"]
    assert r["steps"] == steps and r["seed"] == 403 and r["size"] == size
    assert r["parameters"] == n and r["rows"] == count
    assert r["peak_cuda_bytes"] > 0 and math.isfinite(r["mean_loss"])
    assert 0 < r["train_seconds"] <= r["elapsed_seconds"] < math.inf
    first = {
        k: r["first_update"][k] for k in ("loss", "gradient_norm", "max_abs_delta")
    }
    assert all(v > 0 and math.isfinite(v) for v in first.values())
    fields = (
        "mode",
        "device",
        "gpu",
        "torch",
        "cuda",
        "size",
        "parameters",
        "seed",
        "batch_size",
        "rows",
        "rows_seen",
        "steps",
        "train_seconds",
        "elapsed_seconds",
        "mean_loss",
        "peak_cuda_bytes",
    )
    summary = {k: r[k] for k in fields}
    summary["first_update"] = first
    if steps == 1:
        assert (
            r["mode"] == "smoke"
            and r["batch_size"] == r["rows_seen"] == 32
            and r["validation"] is None
        )
        assert r["first_update"]["loss"] == r["mean_loss"]
    else:
        assert (
            r["mode"] == "train"
            and r["batch_size"] == 64
            and r["width"] == width
            and r["heads"] == heads
        )
        assert r["rows_seen"] == (
            300000 if count == 300000 and steps == 4688 else 64 * steps
        )
        v = r["validation"]
        assert (
            v["rows"] == 4096 and 0 <= v["exact"] <= 4096 and math.isfinite(v["loss"])
        )
        assert v["exact"] / 4096 == v["exact_rate"]
        summary["validation"] = {
            k: v[k] for k in ("rows", "exact", "exact_rate", "loss")
        }
        summary.update(width=width, heads=heads)
    return summary


def one(folder, steps, size, count):
    def load(file):
        return json.loads((folder / file).read_bytes())

    report = load("report.json")
    info = load("bundle.json")
    summary = clean_report(report, steps, size, count)
    hashes = info["source_sha256"]
    assert info["trainer"] == TRAINER and set(hashes) == set(SOURCES)
    assert hashes[TRAINER] == REFERENCE or (steps == 1 and hashes[TRAINER] == SMOKE)
    for name in SOURCES:
        if name != TRAINER:
            assert hashes[name] == digest(ROOT / name)
    summary["source_sha256"] = hashes
    summary["report_sha256"] = digest(folder / "report.json")
    if steps == 1:
        assert (
            info["args"] == ["--smoke"] and not info["dataset"] and not report["files"]
        )
        return summary
    assert info["dataset"] and info["label"] == f"{size}-{count}"
    assert info["args"] == [
        "--size",
        size,
        "--rows",
        str(count),
        "--steps",
        str(steps),
        "--batch-size",
        "64",
        "--seed",
        "403",
    ]
    pins = json.loads((BASE / "evidence/expanded.json").read_bytes())
    manifest = BASE / "evidence/manifest.json"
    assert pins["manifest.json"] == digest(manifest)
    assert info["data_sha256"]["manifest.json"] == pins["manifest.json"]
    compressed = json.loads(manifest.read_bytes())["files"]
    for split in ("train", "valid"):
        name = split + ".jsonl"
        assert info["data_sha256"][name + ".gz"] == compressed[name + ".gz"]["sha256"]
        assert info["expanded_sha256"][name] == pins[name]
        assert report["files"][split] in (
            pins[name],
            compressed[name + ".gz"]["sha256"],
        )
    assert digest(folder / "model.pt") == report["checkpoint_sha256"]
    summary.update(files=report["files"], checkpoint_sha256=report["checkpoint_sha256"])
    return summary


def gather(root, steps):
    if not __debug__:
        raise RuntimeError("Enable evidence checks")
    folder = root / "daero"
    if steps == 1:
        return one(folder, steps, "228k", 32)
    reports = [
        one(folder / f"{size}-{count}", steps, size, count) for size, count in ARMS
    ]
    result = {"conditions": reports}
    assert len({r["gpu"] for r in reports}) == 1
    if steps == 20:
        result.update(forecast(reports))
    return result


def forecast(reports):
    """Reproduce the resource screen. The wall clock and quota checks are separate."""
    assert [(r["size"], r["rows"]) for r in reports] == list(ARMS)
    assert all(r["steps"] == 20 for r in reports)
    estimate = sum(
        r["train_seconds"] * 4688 / 20 + r["elapsed_seconds"] for r in reports
    )
    worst = sum(BUDGET_SECONDS) * 2
    assert worst <= 3 * 3600
    return {
        "estimated_full_seconds": estimate,
        "within_estimate_gate": 0 < estimate <= 2600,
        "capped_seconds_by_job": list(BUDGET_SECONDS),
        "maximum_combined_dual_gpu_seconds": worst,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    parser.add_argument("--steps", type=int, choices=[1, 20, 4688], required=True)
    a = parser.parse_args()
    print(json.dumps(gather(a.root, a.steps), indent=2, allow_nan=False))
