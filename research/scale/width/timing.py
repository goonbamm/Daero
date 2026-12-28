"""Median and tail latency for a warm forward call. Never decodes an app.

The --check path needs only Python. To measure, run with --measure and redirect
stdout to a new file. Use the published archives and a single quiet CPU thread.
"""

import argparse
import json
import platform
import random
from pathlib import Path
from statistics import median
from time import perf_counter_ns

import study as s
from summarize import training, weights

LENGTHS = (8, 24, 48)
FEATURES = 12
WARM, REPEAT = 12, 120
SEED = 406


def schedule(models):
    rng = random.Random(SEED)
    keys = [(m, n) for m in models for n in LENGTHS]
    for _ in range(WARM + REPEAT):
        one = keys[:]
        rng.shuffle(one)
        yield one


def profile(values):
    assert len(values) == REPEAT and all(type(x) is int and x > 0 for x in values)
    ordered = sorted(values)
    p95 = (len(ordered) * 95 + 99) // 100 - 1
    return {
        "n": len(ordered),
        "p50Ms": median(ordered) / 1e6,
        "p95Ms": ordered[p95] / 1e6,
    }


def context(folder):
    trained = {
        name: training(name, folder)
        for name in s.ARMS
        if name == "228k" or (folder / name / "packed.json").is_file()
    }
    return {
        "lock": s.verify_lock(),
        "script": s.digest(Path(__file__)),
        "protocol": s.digest(s.HERE / "FORWARD.ko.md"),
        "models": {name: weights(name, folder, trained) for name in trained},
        "lengths": list(LENGTHS),
        "features": FEATURES,
        "seed": SEED,
        "batch": 1,
        "warmup": WARM,
        "repeat": REPEAT,
    }


def describe(models, history):
    records = {name: {n: [] for n in LENGTHS} for name in models}
    for i, (order, times) in enumerate(zip(schedule(models), history, strict=True)):
        for (m, n), ns in zip(order, times, strict=True):
            assert type(ns) is int and ns > 0
            if i >= WARM:
                records[m][n].append(ns)
    return {
        m: {str(n): profile(raw) for n, raw in by_length.items()}
        for m, by_length in records.items()
    }


def measure(config, folder):
    from infer import restore, select, torch

    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    torch.manual_seed(SEED)
    models = {}
    for m, expected in config["models"].items():
        blob, sha = select(m, folder / "weights" / (m + ".json.gz"))
        assert expected == sha
        models[m] = restore(m, blob)
    # 12 nonzero feature indices per token. Row zero is reserved for padding.
    inputs = {}
    for n in LENGTHS:
        ids = torch.arange(1, n + 1, dtype=torch.long)[None]
        table = (
            torch.arange((n + 1) * FEATURES, dtype=torch.long) * 17 % 8191 + 1
        ).reshape(n + 1, FEATURES)
        table[0].zero_()
        inputs[n] = (ids, table)
    history = []
    cpu = platform.processor() or platform.machine()
    info = Path("/proc/cpuinfo")
    if info.exists():
        cpu = next(
            (
                row.split(":", 1)[1].strip()
                for row in info.read_text().splitlines()
                if row.startswith("model name") and ":" in row
            ),
            cpu,
        )
    with torch.inference_mode():
        for i, order in enumerate(schedule(models)):
            times = []
            for name, n in order:
                net = models[name]
                ids, table = inputs[n]
                before = perf_counter_ns()
                out = net(ids, table)
                ns = perf_counter_ns() - before
                times.append(ns)
                if i in (0, WARM - 1, WARM + REPEAT - 1):
                    assert len(out) == 8
                    assert all(
                        tuple(z.shape[:2]) == (1, 16) and torch.isfinite(z).all()
                        for z in out
                    )
                    assert out[3].shape[-1] == n and out[4].shape[-1] == n
                del out
            history.append(times)
    return {
        "config": config,
        "environment": {
            "cpu": cpu,
            "platform": platform.system() + "-" + platform.machine(),
            "python": platform.python_version(),
            "torch": torch.__version__,
            "threads": torch.get_num_threads(),
            "interop": torch.get_num_interop_threads(),
            "dtype": "float32",
        },
        "summary": describe(config["models"], history),
        "wallNsByRound": history,
    }


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=s.HERE)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument("--measure", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = p.parse_args()
    config = context(args.folder)
    if args.measure:
        print(json.dumps(measure(config, args.folder), indent=2, allow_nan=False))
    else:
        r = s.read(args.folder / "timing.json")
        assert config == r["config"]
        env = r["environment"]
        assert env["threads"] == env["interop"] == 1 and env["dtype"] == "float32"
        assert describe(config["models"], r["wallNsByRound"]) == r["summary"]
        print("Verified CPU timing samples for", list(config["models"]))


if __name__ == "__main__":
    main()
