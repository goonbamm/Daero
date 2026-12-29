"""Integration checks for causal inference, with no test request access."""

import argparse
from pathlib import Path
from unittest.mock import patch

import numpy as np
from corpus import read
from features import blocks, load
from head import Head
from stream import HERE, Engine
from zipstream import BLOCK


def check_pool():
    model = Head(HERE / "model/direct.npz")
    rng = np.random.default_rng(22)
    frames = rng.normal(size=(185, 512)).astype(np.float32)
    once = model.stream()
    expected = once.accept(frames, True)
    for width in [1, 8, 17, 32, 128]:
        pool = model.stream()
        for i in range(0, len(frames), width):
            pool.accept(frames[i : i + width])
        actual = pool.accept(frames[:0], True)
        np.testing.assert_allclose(pool.logits, once.logits, atol=1e-4)
        assert actual[0] == expected[0]
        assert pool.frames == len(frames)
        assert pool.total.shape == (6, 80)
        assert model.stream().accept(frames[:16]) == (None, 0.0)


def check_stream(path, wav):
    engine = Engine(path, direct_only=True)
    try:
        # No tokens or decoder graphs even in memory.
        assert not hasattr(engine.encoder, "predictor")
        with patch.object(engine.encoder, "decoder", side_effect=AssertionError):
            silent = bytes(BLOCK * 2)
            for n in [0, 1, 20]:
                turn = engine.start()
                for i in range(n):
                    packet = turn.accept(silent)
                    if packet:
                        assert packet["source"] is None
                assert turn.finish()["source"] is None
                for method in [turn.finish, lambda turn=turn: turn.accept(silent)]:
                    try:
                        method()
                    except RuntimeError:
                        pass
                    else:
                        raise AssertionError("Accepted input after stop")
            if wav:
                packets = list(blocks(load(wav)))
                expected = read(HERE / "demo.jsonl")[0]["target"]

                def run(prefix):
                    turn = engine.start()
                    events = [turn.accept(pcm) for pcm in prefix]
                    assert turn.audio.decode_ms == 0
                    assert all(e is None or e["transcript"] is None for e in events)
                    return turn, events

                turn, events = run(packets)
                assert all(e is None for e in events[:5])
                assert events[5]["audioMs"] == 480
                # A strictly shorter stream must already contain a real
                # proposal, before a stop or any future samples are supplied.
                first = next(
                    i
                    for i, e in enumerate(events[:-1])
                    if e and e["prediction"] == expected
                )
                partial, short = run(packets[: first + 1])
                assert short == events[: first + 1] and short[-1]["source"]
                final = turn.finish()
                assert final["prediction"] == expected and final["final"]
                assert final["source"] == short[-1]["source"]
                assert partial.audio.closed is False
    finally:
        engine.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("model", type=Path)
    p.add_argument("--example", type=Path)
    args = p.parse_args()
    check_pool()
    check_stream(args.model, args.example)
    print(
        "Pool, decoder isolation, silence, lifecycle and supplied demo checks passed."
    )
