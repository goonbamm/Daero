"""Verify simultaneous comparison against independent CPU replays, without timing."""

import argparse
import gzip
import json
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE))
sys.path.insert(0, str(BASE / "incremental"))

from common import sha
from features import blocks, load
from scope.scope_model import Scope
from selfcheck.paired import Paired
from stream import Engine


def check(args):
    model = Paired(Scope())
    engine = Engine(args.zipformer)
    counts = {"utterances": 0, "packets": 0, "stagedUpdates": 0, "finalDecisions": 0}
    try:
        for n in (0, 1, 2, 4, 5, 6, 7, 8, 9, 175):
            turn = model.start(engine)
            for _ in range(n):
                turn.accept(bytes(2560))
            final = turn.finish()
            assert not final["source"] and not final["transcript"]
            assert (
                not final["comparison"]["previous"] and not final["comparison"]["text"]
            )
            assert final["audioMs"] == n * 80
        with gzip.open(args.results / "runs.jsonl.gz") as f:
            for r in map(json.loads, f):
                audio = load(args.wav / (r["id"] + ".wav"))
                assert sha(audio) == r["sha256"]
                expected = {p["mode"]: p["events"] for p in r["runs"]}
                packets = list(blocks(audio))
                turn = model.start(engine)
                events = [e for p in packets if (e := turn.accept(p)) is not None]
                final = turn.finish()
                events.append(final)
                for actual, ref in zip(events, expected["staged"], strict=True):
                    for field in (
                        "source",
                        "partial",
                        "prediction",
                        "final",
                        "audioMs",
                    ):
                        assert actual[field] == ref[field]
                    assert actual["transcript"] is None
                    assert ("comparison" in actual) == actual["final"]
                comparison = final["comparison"]
                for mode in ("previous", "text"):
                    assert comparison[mode] == expected[mode][-1]["source"]
                assert comparison["other"] == bool(expected["text"][-1].get("other"))
                assert (
                    turn.current.audio.encoder_ms == turn.previous.audio.encoder_ms == 0
                )
                counts["utterances"] += 1
                counts["packets"] += len(packets)
                counts["stagedUpdates"] += len(events)
                counts["finalDecisions"] += 3
                if counts["utterances"] % 30 == 0:
                    print(counts["utterances"], file=sys.stderr, flush=True)
    finally:
        engine.close()
    assert counts["utterances"] == 180
    print(json.dumps(counts, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("zipformer", "wav", "results"):
        parser.add_argument(key, type=Path)
    check(parser.parse_args())
