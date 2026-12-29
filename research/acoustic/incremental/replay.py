"""One-pass comparison from PCM. Runs one path at a time and leaves all grading offline."""

import argparse
import hashlib
import json
import platform
import random
import subprocess
from importlib.metadata import version
from pathlib import Path

from common import HERE, read, sha, validate

# common puts the parent acoustic scripts on the import path.
# isort: split
from bench import literal, trace
from features import blocks, load
from live import Staged
from stream import Engine

ROUTES = ("staged", "direct", "text", "lexical", "joint")


class Comparison:
    def __init__(self, zipper, head, routes=ROUTES):
        self.engine = Engine(
            zipper, direct_only=all(k in ("staged", "direct") for k in routes)
        )
        self.routes = {
            k: Staged(head, mode=k)
            for k in routes
            if k in ("staged", "lexical", "joint")
        }

    def start(self, mode):
        if mode in self.routes:
            return self.routes[mode].start(self.engine)
        return self.engine.start(mode)

    def close(self):
        self.engine.close()


def file_hash(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def run(args, *, routes=ROUTES, factory=Comparison, artifacts=None, exclude=()):
    rows = read(args.manifest)
    validate(rows)
    rng = random.Random(15364)
    rng.shuffle(rows)
    cfg = json.loads((args.head / "config.json").read_text())
    metadata = {
        "machine": platform.machine(),
        "python": platform.python_version(),
        "node": subprocess.check_output(["node", "-v"], text=True).strip(),
        "dependencies": {
            x: version(x)
            for x in ["numpy", "onnxruntime", "kaldi-native-fbank", "supertonic"]
        },
        "artifacts": {
            (
                str(p.relative_to(args.head)) if p.is_relative_to(args.head) else p.name
            ): file_hash(p)
            for p in [
                *sorted(args.head.rglob("*.npz")),
                args.head / "config.json",
                args.manifest,
                *sorted(args.zipformer.glob("*.int8.onnx")),
                args.zipformer / "tokens.txt",
            ]
        },
        "routes": routes,
        "order": 15364,
        "seed": cfg["seed"],
    }
    if artifacts:
        assert not set(artifacts).intersection(metadata["artifacts"])
        metadata["artifacts"].update(artifacts)
    seen = set(json.loads((args.head / "hashes.json").read_text())).union(exclude)
    args.out.mkdir(parents=True, exist_ok=True)
    outpath = args.out / "runs.jsonl"
    prev = read(outpath) if outpath.exists() and args.resume else []
    config = args.out / "environment.json"
    if prev:
        assert json.loads(config.read_text()) == json.loads(json.dumps(metadata))
        assert len(prev) <= len(rows)
    elif outpath.exists():
        raise FileExistsError("Choose a fresh output directory")
    config.write_text(json.dumps(metadata, indent=2) + "\n")
    paths = factory(args.zipformer, args.head)
    try:
        warm = list(blocks(load(args.wav / "example.wav")))
        for mode in routes:
            trace(paths, mode, warm)
        cycle = list(routes)
        with outpath.open("a" if prev else "x", encoding="utf8") as dst:
            for i, row in enumerate(rows):
                # Rotate within shuffled blocks. Each path runs once per
                # position per complete block, including the first and last.
                if i % len(cycle) == 0:
                    rng.shuffle(cycle)
                raw = load(args.wav / (row["id"] + ".wav"))
                digest = sha(raw)
                assert digest not in seen
                seen.add(digest)
                order = cycle[:]
                cycle = cycle[1:] + cycle[:1]
                if i < len(prev):
                    assert prev[i]["id"] == row["id"] and prev[i]["sha256"] == digest
                    continue
                packets = list(blocks(raw))
                assert 1 <= len(packets) <= 175
                result = [trace(paths, mode, packets) for mode in order]
                asr = [
                    [event["transcript"] for event in run["events"]]
                    for run in result
                    if run["mode"] in ("text", "joint", "lexical")
                ]
                assert asr[0] == asr[1] == asr[2]
                result.append(literal(paths.engine, "text", row["text"]))
                item = {
                    "id": row["id"],
                    "sha256": digest,
                    "stop": len(packets) * 80,
                    "duration": len(raw) / 32,
                    "runs": result,
                }
                print(
                    json.dumps(item, ensure_ascii=False, separators=(",", ":")),
                    file=dst,
                    flush=True,
                )
                if i % 10 == 0 or i == len(rows) - 1:
                    print(i + 1, len(rows), flush=True)
    finally:
        paths.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for name in ("zipformer", "wav", "manifest", "out"):
        p.add_argument(name, type=Path)
    p.add_argument("--head", type=Path, default=HERE / "model")
    p.add_argument(
        "--resume",
        action="store_true",
        help="Continue the exact same frozen comparison from complete rows",
    )
    run(p.parse_args())
