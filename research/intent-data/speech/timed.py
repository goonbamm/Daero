"""Per-packet CPU replay. Archive durations, transcripts and code, never the audio."""

import argparse
import hashlib
import json
import platform
from importlib.metadata import version
from pathlib import Path
from time import perf_counter_ns

from recognize import Engine, Scope, load, blocks


def emit(obj):
    return (
        json.dumps(obj, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        + "\n"
    )


def capture(packets, engine, head, direct):
    start = perf_counter_ns()
    stream = head.start(engine) if direct else engine.encoder.stream(decode=True)
    us = [round((perf_counter_ns() - start) / 1000)]
    changes = []
    previous = None
    for index, packet in enumerate(packets, 1):
        start = perf_counter_ns()
        value = stream.accept(packet)
        if direct:
            if value is not None:
                assert value["transcript"] is None and not value["final"]
                candidate = {"source": value["source"], "partial": value["partial"]}
            else:
                candidate = previous
        else:
            candidate = stream.text if len(value) else previous
        if candidate != previous:
            changes.append([index * 80, candidate])
            previous = candidate
        us.append(round((perf_counter_ns() - start) / 1000))
    start = perf_counter_ns()
    done = stream.finish()
    last = done["source"] if direct else stream.text
    us.append(round((perf_counter_ns() - start) / 1000))
    if direct:
        assert done["final"] and done["transcript"] is None
    return {"stop": 80 * len(packets), "changes": changes, "last": last, "us": us}


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zipformer", type=Path)
    parser.add_argument("wav", type=Path)
    parser.add_argument("dev", type=Path)
    parser.add_argument("--resume", action="store_true")
    args = parser.parse_args()
    assert __debug__
    old = Path(__file__).resolve().parents[1] / "results" / "speech-report.json"
    assert (
        digest(args.dev / "streams.jsonl")
        == json.loads(old.read_text())["sha256"]["streams"]
    )

    def read(path):
        return [json.loads(l) for l in path.read_text(encoding="utf-8").splitlines()]

    signals = read(args.dev / "limits.jsonl")
    original = read(args.dev / "streams.jsonl")
    assert len(signals) == len(original) == 128
    out = args.dev / "timed.jsonl"
    env = args.dev / "timed-env.json"
    meta = {
        "machine": platform.machine(),
        "python": platform.python_version(),
        "modules": {
            m: version(m) for m in ("numpy", "onnxruntime", "kaldi-native-fbank")
        },
        "model": {
            f.name: digest(f)
            for f in [
                *sorted(args.zipformer.glob("*.int8.onnx")),
                args.zipformer / "tokens.txt",
            ]
        },
        "script": digest(Path(__file__)),
        "limits": digest(args.dev / "limits.jsonl"),
    }
    if args.resume:
        prev = read(out)
        assert len(prev) <= 128 and json.loads(env.read_text()) == meta
    else:
        prev = []
        assert not out.exists()
        env.write_text(json.dumps(meta, indent=2) + "\n")
    engine = Engine(args.zipformer, direct_only=False)
    head = Scope()
    try:
        with out.open("a" if args.resume else "x", encoding="utf-8") as sink:
            for index, (signal, old) in enumerate(zip(signals, original, strict=True)):
                key = signal["id"]
                raw = load(args.wav / (key + ".wav"))
                assert (
                    hashlib.sha256(raw).hexdigest() == signal["sha256"] == old["sha256"]
                )
                assert old["id"] == key
                assert signal["stop"] % 80 == 0 and 80 <= signal["stop"] <= 14000
                n = signal["stop"] * 32
                packets = {
                    "full": list(blocks(raw)),
                    "auto": list(blocks(raw[:n].ljust(n, b"\x00"))),
                }
                if index == 0:
                    for direct in (False, True):
                        capture(packets["full"], engine, head, direct)
                if index < len(prev):
                    assert prev[index]["id"] == key
                    continue
                row = {"id": key, "full": {}, "auto": {}}
                modes = [
                    ("full", "asr"),
                    ("auto", "direct"),
                    ("full", "direct"),
                    ("auto", "asr"),
                ]
                shift = (index + index // 4) % 4
                for mode, name in modes[shift:] + modes[:shift]:
                    data = capture(packets[mode], engine, head, name == "direct")
                    row[mode][name] = data
                    if mode == "full":
                        assert {k: v for k, v in data.items() if k != "us"} == old[
                            name
                        ], key
                sink.write(emit(row))
                sink.flush()
                if (index + 1) % 8 == 0 or index == 0:
                    print(index + 1, len(signals), flush=True)
    finally:
        engine.close()


if __name__ == "__main__":
    run()
