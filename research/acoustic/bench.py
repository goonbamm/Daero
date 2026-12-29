"""Replay independent CPU streams at simulated 80 ms arrival times. Score later."""

import argparse
import hashlib
import json
import platform
import random
import re
import subprocess
import time
from importlib.metadata import version
from itertools import permutations
from pathlib import Path

from corpus import FIELDS, OPS, TESTS, read, unseen
from features import blocks, load
from stream import HERE, Engine

ROUTES = ("direct", "text", "public", "matched")
clock = time.perf_counter_ns


def digest(data):
    return hashlib.sha256(data).hexdigest()


def trace(engine, mode, packets):
    start = clock()
    turn = engine.start(mode)
    ready = busy = (clock() - start) / 1e6
    events = []
    max_lag = 0.0
    for i, packet in enumerate([*packets, None]):
        arrival = min(i + 1, len(packets)) * 80
        start = clock()
        event = turn.accept(packet) if packet is not None else turn.finish()
        elapsed = (clock() - start) / 1e6
        busy += elapsed
        ready = max(arrival, ready) + elapsed
        if packet is not None:
            max_lag = max(max_lag, ready - arrival)
        if event is not None:
            event.pop("slots")
            if event["confidence"] is not None:
                event["confidence"] = round(event["confidence"], 5)
            events.append(dict(ready=round(ready, 3), **event))
    return {
        "mode": mode,
        "work": round(busy, 3),
        "maxLag": round(max_lag, 3),
        "encoder": round(turn.audio.encoder_ms, 3),
        "decode": round(turn.audio.decode_ms, 3),
        "head": round(turn.head_ms, 3),
        "planner": round(turn.plan_ms, 3),
        "events": events,
    }


def literal(engine, mode, text):
    engine.call(mode="begin", planner=mode)
    start = clock()
    event = engine.call(mode=mode, final=True, text=text)
    elapsed = (clock() - start) / 1e6
    event.pop("slots")
    return {"mode": "clean-" + mode, "work": round(elapsed, 3), "events": [event]}


def cases():
    original = read(HERE / "goals.jsonl") + read(HERE / "extra.jsonl")
    train = [r for r in original if r["split"] in ("train", "negative", "dev")]
    controlled = [r for r in original if r["split"] in ("novel", "familiar")]
    blind = read(HERE / "blind.jsonl")
    assert len(blind) == 36 and sum(r["split"] == "blind" for r in blind) == 24
    seen = {tuple(r["target"]) for r in train if r["target"]}
    assert len(seen) == 96 and len(controlled) == 48
    norm = lambda x: re.sub(r"[\s.?!,]", "", x)
    allrows = train + controlled + blind + read(HERE / "demo.jsonl")
    for prop in ["text", "id", "seed"]:
        assert len({norm(str(r[prop])) for r in allrows}) == len(allrows), prop
    for r in controlled + blind:
        assert r["voice"] in ("F5", "M5") and re.fullmatch("[a-z]+[0-9]{3}", r["id"])
        if r["split"] == "outside":
            assert r["target"] is None
        else:
            f, g, o, t, v = r["target"]
            assert f in FIELDS and type(g) == bool and o in OPS and t in TESTS
            assert (t == "none" and v == 0) or (t != "none" and v in (10, 20))
            assert (tuple(r["target"]) not in seen) == unseen(g, o, t)
            if r["split"] != "blind":
                assert unseen(g, o, t) == (r["split"] == "novel")
    return controlled + blind


def run(args):
    rows = cases()
    random.Random(847).shuffle(rows)
    model = HERE / "model/direct.npz"
    train = json.loads((HERE / "model/training.json").read_text())
    assert digest(model.read_bytes()) == train["sha256"]
    hashes = set(train["pcmHashes"].values())
    args.output.mkdir(parents=True, exist_ok=True)
    metadata = {
        "platform": platform.machine(),
        "python": platform.python_version(),
        "node": subprocess.check_output(["node", "-v"], text=True).strip(),
        "libraries": {
            x: version(x) for x in ["numpy", "onnxruntime", "kaldi-native-fbank"]
        },
        "models": {
            p.name: digest(p.read_bytes())
            for p in [
                model,
                *sorted(args.model.glob("*.int8.onnx")),
                args.model / "tokens.txt",
            ]
        },
    }
    (args.output / "environment.json").write_text(json.dumps(metadata, indent=2) + "\n")
    engine = Engine(args.model)
    orders = list(permutations(ROUTES))
    try:
        warm = list(blocks(load(args.folder / "example.wav")))
        for mode in ROUTES:
            trace(engine, mode, warm)
        with (args.output / "runs.jsonl").open("x") as out:
            for i, r in enumerate(rows):
                raw = load(args.folder / (r["id"] + ".wav"))
                key = digest(raw)
                assert key not in hashes
                hashes.add(key)
                packets = list(blocks(raw))
                assert len(packets) <= 175
                results = [trace(engine, m, packets) for m in orders[i % len(orders)]]
                assert (
                    len(
                        {
                            a["events"][-1]["transcript"]
                            for a in results
                            if a["mode"] != "direct"
                        }
                    )
                    == 1
                )
                results.extend(literal(engine, m, r["text"]) for m in ROUTES[1:])
                record = {
                    "id": r["id"],
                    "sha256": key,
                    "duration": len(raw) / 32,
                    "stop": len(packets) * 80,
                    "runs": results,
                }
                print(
                    json.dumps(record, ensure_ascii=False, separators=(",", ":")),
                    file=out,
                    flush=True,
                )
                if not i % 8:
                    print(i + 1, len(rows), flush=True)
    finally:
        engine.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k in ["model", "folder", "output"]:
        p.add_argument(k, type=Path)
    run(p.parse_args())
