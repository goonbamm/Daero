"""Check direct-only operation, turn isolation and partial decisions with a real encoder."""

import argparse
from pathlib import Path
from unittest.mock import patch

import numpy as np
from common import BASE, HERE, read

# isort: split
from features import blocks, load
from live import Partial, Settings, Staged
from policy import Decision, Estimate, Policy
from stream import Engine
from zipstream import BLOCK


def raises(exception, function, *args):
    try:
        function(*args)
    except exception:
        return
    raise AssertionError(f"Expected {exception.__name__}")


def test_policy():
    # An unobserved bound or comparator must not be treated as a default filter.
    def row(value, team=True, op="sum", p=1.0):
        return Estimate(("시간", team, op, *value), (p,) * 5, p)

    bad = [(None, None), ("gt", None), ("ge", 0), ("none", 20)]
    for value in bad:
        e = row(value)
        assert e.key is None
        assert Decision(Policy()).accept(e, True) is None
        cues = Partial(Settings(Policy()))
        assert cues.accept(e) == {}
        assert "filter" not in cues.accept(e)
    cue = Partial(Settings(Policy()))
    e = row(("gt", 10), op=None)
    assert not cue.accept(e)
    assert cue.accept(e) == {"field": "시간", "team": True, "filter": ["gt", 10]}
    assert e.key is None
    assert "filter" not in cue.accept(row(("ge", 10)))
    assert not cue.accept(row(("gt", 10), p=0.5))
    d = Decision(Policy(dwell=2))
    k = row(("ge", 20))
    assert not d.accept(k, False) and not d.accept(k, False)
    assert d.accept(k, False) == list(k.fields)
    assert d.accept(e, False) is None and d.accept(k, False) is None
    assert d.accept(k, False) == list(k.fields)
    assert d.accept(row(("ge", 20), p=0.1), True) is None
    # Support can dip after the zero-padding flush. Only the immediately
    # visible, still complete and identical prediction can be retained.
    for current, expected in [
        (Estimate(k.fields, k.prob, 0.73), list(k.fields)),
        (Estimate(k.fields, k.prob, 0.13), None),
        (Estimate(k.fields, (0.68,) * 5, 0.73), None),
        (Estimate(row(("gt", 20)).fields, k.prob, 0.73), None),
        (row(("gt", None)), None),
    ]:
        rule = Policy(end=0.95, minimum=0.90, keep=True)
        gate = Decision(rule)
        for _ in range(3):
            before = gate.accept(k, False)
        assert before and gate.accept(current, True) == expected
        assert Decision(rule).accept(current, True) is None
        assert gate.accept(e, False) is None
        assert gate.accept(current, True) is None


def check(encoder, head, wav):
    check_model(encoder, Staged(head), wav)


def check_model(encoder, model, wav):
    runtime = Engine(encoder, direct_only=True)
    try:
        assert not hasattr(runtime.encoder, "predictor")
        assert not hasattr(runtime.encoder, "joiner")
        with patch.object(runtime.encoder, "decoder", side_effect=AssertionError):
            silence = bytes(2 * BLOCK)
            click = b"\0\x80" + silence[2:]
            for trial in [[], [silence], [click, click] + [silence] * 15]:
                turn = model.start(runtime)
                assert turn.audio.recognizer is None
                raises(ValueError, turn.accept, silence[:-2])
                raises(ValueError, turn.accept, silence * 2)
                results = [e for b in trial if (e := turn.accept(b))] + [turn.finish()]
                assert results[-1]["audioMs"] == len(trial) * 80
                assert all(
                    not e["source"] and not e["partial"] and e["transcript"] is None
                    for e in results
                )
                raises(RuntimeError, turn.finish)
                raises(RuntimeError, turn.accept, silence)
            # Future samples of another turn must not modify this one.
            data = list(blocks(load(wav)))
            left = model.start(runtime)
            right = model.start(runtime)
            cues = []
            first = 0
            for i, b in enumerate(data):
                event = left.accept(b)
                assert event == right.accept(b)
                if not event:
                    continue
                assert i >= 5 and (i - 5) % 4 == 0 and event["audioMs"] == (i + 1) * 80
                assert not event["final"] and event["transcript"] is None
                if event["partial"]:
                    assert not event["source"]
                    if event["partial"].get("team") or event["partial"].get("field"):
                        cues.append(event["audioMs"])
                if event["source"] and not first:
                    first = event["audioMs"]
            final = left.finish()
            assert final["final"] and not final["partial"]
            assert final["prediction"] == read(BASE / "demo.jsonl")[0]["target"]
            assert not right.audio.closed
            assert right.finish() == final
            assert not left.audio.decode_ms and not right.audio.decode_ms
            assert (
                cues and min(cues) < len(data) * 80 and (not first or min(cues) < first)
            )
            broken = model.weights.stream()
            raises(ValueError, broken.advance, np.empty((3, 512), np.float32))
            raises(ValueError, broken.advance, np.empty((8, 513), np.float32))
            print(
                "Direct-only, isolated turns, incomplete cues, PCM, silence, stop OK."
            )
            print(
                "Example",
                len(data) * 80,
                "ms, first input",
                min(cues),
                "ms, first draft",
                first or "at stop",
            )
    finally:
        runtime.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("encoder", type=Path)
    p.add_argument("example", type=Path)
    p.add_argument("--head", type=Path, default=HERE / "model")
    args = p.parse_args()
    test_policy()
    check(args.encoder, args.head, args.example)
