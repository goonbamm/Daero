"""Two independent 80 ms CPU passes over the same local synthetic fixtures."""

import argparse
import hashlib
import json
import sys
from pathlib import Path
from time import perf_counter_ns

BASE = Path(__file__).resolve().parents[2] / "acoustic"
sys.path[:0] = [
    str(BASE / "incremental" / "scope"),
    str(BASE / "incremental"),
    str(BASE),
]
from features import blocks, load
from scope.scope_model import Scope
from stream import Engine

MANIFEST = "3f57b98e55907bc8b9e2c2063c8258420265af88e824d3152a0b0f05cb0dc0cb"


def run_pass(pcm, engine, head, direct):
    # Deliberately pass only PCM and frozen models. Text and goal IDs
    # never enter either stream. Direct mode never asks for a transcript.
    start = perf_counter_ns()
    stream = head.start(engine) if direct else engine.encoder.stream(decode=True)
    changes = []
    changed = None
    for n, part in enumerate(blocks(pcm), 1):
        value = stream.accept(part)
        if direct:
            if value is None:
                continue
            assert not value["final"] and value["transcript"] is None
            current = {"source": value["source"], "partial": value["partial"]}
        else:
            if not len(value):
                continue
            current = stream.text
        if current != changed:
            changes.append([80 * n, current])
            changed = current
    stop = perf_counter_ns()
    done = stream.finish()
    end = perf_counter_ns()
    if direct:
        assert done["final"] and done["transcript"] is None
        final = done["source"]
    else:
        final = stream.text
    data = {"stop": 80 * n, "changes": changes, "last": final}
    timing = {
        "totalMs": round((end - start) / 1e6, 3),
        "flushMs": round((end - stop) / 1e6, 3),
    }
    return data, timing


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zipformer", type=Path)
    parser.add_argument("wav", type=Path)
    parser.add_argument("dataset", type=Path)
    parser.add_argument(
        "--check", action="store_true", help="one unscored technical test"
    )
    args = parser.parse_args()
    buf = (args.dataset / "voice.jsonl").read_bytes()
    assert hashlib.sha256(buf).hexdigest() == MANIFEST
    ids = [json.loads(s)["id"] for s in buf.splitlines()]
    assert len(set(ids)) == 128
    paths = [args.wav / (k + ".wav") for k in ids]
    if not args.check:
        assert all(p.is_file() for p in paths)
    engine = Engine(args.zipformer, direct_only=False)
    head = Scope()
    try:
        for direct in (False, True):
            run_pass(load(paths[0]), engine, head, direct)
        if args.check:
            print("Warmed both streaming routes without saving predictions.")
            return
        seen = set()
        batch = []
        timings = []
        for index, (key, path) in enumerate(zip(ids, paths, strict=True)):
            pcm = load(path)
            digest = hashlib.sha256(pcm).hexdigest()
            assert digest not in seen and len(pcm) > 0
            seen.add(digest)
            record = {"id": key, "sha256": digest, "ms": len(pcm) / 32}
            clock = {"id": key}
            # Alternate order independently of voice (two voices per text).
            for direct in [True, False] if (index // 2 + index) % 2 else [False, True]:
                name = "direct" if direct else "asr"
                record[name], clock[name] = run_pass(pcm, engine, head, direct)
            assert record["direct"]["stop"] == record["asr"]["stop"]
            assert 0 <= record["asr"]["stop"] - record["ms"] < 80
            batch.append(record)
            timings.append(clock)
            if len(batch) % 16 == 0:
                print(len(batch), len(ids), flush=True)
        for path, data in [("streams.jsonl", batch), ("speech-times.jsonl", timings)]:
            (args.dataset / path).write_text(
                "".join(
                    json.dumps(
                        row, ensure_ascii=False, separators=(",", ":"), allow_nan=False
                    )
                    + "\n"
                    for row in data
                ),
                encoding="utf-8",
            )
    finally:
        engine.close()


if __name__ == "__main__":
    main()
