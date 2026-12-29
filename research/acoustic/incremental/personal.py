"""Opt-in offline test on consented recordings. Outputs only aggregate counts and delays."""

import argparse
import json
import subprocess
import wave
from pathlib import Path

import numpy as np
from common import HERE, read

# isort: split
from bench import trace
from features import blocks
from replay import Comparison

ROUTES = ("staged", "direct", "text")


def audio_file(root, file):
    # Only PCM files next to this caller-provided manifest.
    path = (root / file).resolve()
    if path.parent != root.resolve() or path.suffix.lower() != ".wav":
        raise ValueError("Supply a WAV next to the local manifest")
    with wave.open(str(path), "rb") as w:
        if (w.getframerate(), w.getnchannels(), w.getsampwidth()) != (
            16000,
            1,
            2,
        ) or not 0 < w.getnframes() <= 14 * 16000:
            raise ValueError("Expected mono 16 kHz PCM16 up to 14 seconds")
        pcm = w.readframes(w.getnframes())
    # Match the public test's end definition. Never gate intermediate frames on future samples.
    last = np.flatnonzero(np.abs(np.frombuffer(pcm, "<i2").astype(np.int32)) >= 164)
    if not len(last):
        raise ValueError("No audible speech")
    return pcm[: 2 * (int(last[-1]) + 1)]


def run(args):
    records = read(args.manifest)
    if not records:
        raise ValueError("No local clips")
    models = Comparison(args.zipformer, args.head, ROUTES)
    if args.agreement:
        from agreement.consensus import Consensus

        models.routes["staged"] = Consensus()
    if args.scope:
        from scope.scope_model import Scope

        models.routes["staged"] = Scope()
    with subprocess.Popen(
        ["node", HERE / "private.mjs"],
        stdin=subprocess.PIPE,
        text=True,
        encoding="utf-8",
    ) as check:
        try:
            for i, record in enumerate(records):
                raw = audio_file(args.manifest.parent, record["file"])
                packets = list(blocks(raw))
                if i == 0:
                    for route in ROUTES:
                        trace(models, route, packets)
                j = i % len(ROUTES)
                runs = [trace(models, m, packets) for m in ROUTES[j:] + ROUTES[:j]]
                for r in runs:
                    for e in r["events"]:
                        e["transcript"] = None
                item = {
                    "id": i,
                    "target": record["target"],
                    "duration": len(raw) / 32,
                    "stop": len(packets) * 80,
                    "runs": runs,
                }
                print(
                    json.dumps(item, ensure_ascii=False), file=check.stdin, flush=True
                )
        finally:
            models.close()
            check.stdin.close()
        if check.wait():
            raise RuntimeError("Local grading failed")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("zipformer", type=Path)
    p.add_argument("manifest", type=Path)
    options = p.add_mutually_exclusive_group()
    options.add_argument("--head", type=Path, default=HERE / "model")
    options.add_argument("--agreement", action="store_true")
    options.add_argument("--scope", action="store_true")
    run(p.parse_args())
