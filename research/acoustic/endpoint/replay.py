"""Compare the exact same clean microphone bytes for two stopping rules.

This measures behavior, not wall-clock timing. Each turn runs its own real
Zipformer stream, planner and VM. The explicit button has ideal timing. For
automatic stopping, use the first triggering packet, without device latency
or the last partial AudioWorklet block. The independent browser test exercises
the actual button, flush and queued audio.
"""

import argparse
import gzip
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent / "incremental" / "agreement"
sys.path.insert(0, str(ROOT))
from paths import CONTEXT

# isort: split
from common import read, sha
from consensus import Consensus
from features import blocks, load
from stream import Engine


def run(engine, model, pcm):
    current = model.start(engine)
    draft = []
    for p in blocks(pcm):
        event = current.accept(p)
        if event and event["source"]:
            draft.append(event["audioMs"])
    result = current.finish()
    assert result["transcript"] is None and current.audio.decode_ms == 0
    return {
        "ms": result["audioMs"],
        "first": draft[0] if draft else None,
        "source": result["source"],
    }


def compare(a):
    data = json.loads(a.detector.read_text())
    cases = read(ROOT / "data/holdout.jsonl")
    with gzip.open(ROOT / "results/runs.jsonl.gz") as f:
        digests = {r["id"]: r["sha256"] for r in map(json.loads, f)}
    assert len(cases) == len(data["records"]) == len(digests) == 180
    assert data["task"] == "check" and len(data["summary"]) == 1
    assert CONTEXT.parent == ROOT.parent
    assert not a.out.exists()
    engine = Engine(a.model, direct_only=True)
    model = Consensus()
    try:
        with gzip.open(a.out, "xt") as f:
            for i, (case, record) in enumerate(
                zip(cases, data["records"], strict=True), 1
            ):
                uid = case["id"]
                raw = load(a.wav / (uid + ".wav"))
                assert uid == record["id"] and record["pcm"] == digests[uid] == sha(raw)
                control = record["clean"]
                manual = bytes(control["lead"] * 32) + raw
                assert len(manual) == int(control["end"] * 32)
                stop = control["stops"][0] or 14000
                assert 0 < stop <= 14000 and stop % 80 == 0
                auto = manual[: stop * 32].ljust(stop * 32, b"\0")
                row = {
                    "id": uid,
                    "manual": run(engine, model, manual),
                    "auto": run(engine, model, auto),
                }
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
                if i % 20 == 0:
                    print(i, len(cases), flush=True)
    finally:
        engine.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for arg in ("model", "wav", "detector", "out"):
        parser.add_argument(arg, type=Path)
    compare(parser.parse_args())
