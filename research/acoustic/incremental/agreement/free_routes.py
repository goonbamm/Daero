"""Secondary audit of the existing 36 unrestricted goals. No new blind scores."""

import argparse
import gzip
import json
from pathlib import Path

from paths import CONTEXT

# isort: split
from common import read, sha
from consensus import Consensus
from features import blocks, load
from stream import Engine
from zipstream import ZipStream


def capture(args):
    original = CONTEXT / "data/free.jsonl"
    cases = read(original)
    with gzip.open(CONTEXT / "results/free.json.gz") as f:
        earlier = json.load(f)
    assert len(cases) == 36 and earlier["manifest"] == sha(original.read_bytes())
    engine = Engine(args.zipformer, direct_only=True)
    new = Consensus()
    reference = ZipStream(args.zipformer, decode=True)
    assert not hasattr(engine.encoder, "predictor")
    results = []
    try:
        for item, saved in zip(cases, earlier["records"], strict=True):
            assert item["id"] == saved["id"] and item["target"] is None
            raw = load(args.wav / (item["id"] + ".wav"))
            assert saved["sha256"] == sha(raw)
            parts = list(blocks(raw))
            current = new.start(engine)
            decisions = [e for packet in parts if (e := current.accept(packet))]
            last = current.finish()
            assert not current.audio.decode_ms and last["transcript"] is None
            # A separate stream decodes the identical bytes only for the controls.
            asr = reference.stream()
            hypotheses = []
            for packet in parts:
                if (
                    len(asr.accept(packet))
                    and asr.text
                    and (not hypotheses or hypotheses[-1] != asr.text)
                ):
                    hypotheses.append(asr.text)
            asr.finish()
            results.append(
                {
                    "id": item["id"],
                    "sha256": saved["sha256"],
                    "hypotheses": hypotheses,
                    "transcript": asr.text,
                    "draft": any(bool(e["source"]) for e in decisions),
                    "partial": any(bool(e["partial"]) for e in decisions),
                    "final": last["source"],
                }
            )
    finally:
        engine.close()
    return results


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for key in ("zipformer", "wav", "out"):
        p.add_argument(key, type=Path)
    a = p.parse_args()
    if a.out.exists():
        raise FileExistsError("Use a fresh path")
    a.out.write_text(json.dumps(capture(a), ensure_ascii=False, indent=2) + "\n")
