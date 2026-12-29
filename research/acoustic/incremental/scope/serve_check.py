"""Verify the actual streaming profile, including all draft and closure decisions."""

import argparse
import json
from pathlib import Path

import numpy as np
from adjacent import ROOT

# isort: split
from assess import data, samples
from calibrate import table, timings
from common import BASE, read
from features import blocks, load
from scope.scope_model import Scope
from stream import Engine


def verify(a):
    model = Scope()
    chosen = json.loads((ROOT / "results/finish.json").read_text())[-1]
    assert chosen["rule"] == {"floor": 0.4, "allowBelow": 0}
    count = {}
    for name, items, folder in data(a.work, a.second, a.third):
        all_steps = []
        for chunks in samples(items, folder):
            pool = model.weights.stream()
            assert pool.accept(chunks[0][:0]) is None
            steps = [pool.accept(x) for x in chunks[:-1]]
            pool.ending = True
            steps.append(pool.accept(chunks[-1]))
            whole = model.weights.stream()
            whole.ending = True
            single = whole.accept(np.vstack(chunks))
            assert steps[-1].fields == single.fields
            np.testing.assert_allclose(
                [*steps[-1].prob, steps[-1].support],
                [*single.prob, single.support],
                atol=1e-5,
                rtol=1e-4,
            )
            all_steps.append(steps)
        report = table(items, all_steps, timings(items, folder), model.settings.policy)
        assert {k: report[k] for k in chosen[name]} == chosen[name], (
            name,
            report,
            chosen[name],
        )
        count[name] = sum(map(len, all_steps))
    engine = Engine(a.model, direct_only=True)
    try:
        pcm = load(a.wav)
        turn = model.start(engine)
        events = [e for packet in blocks(pcm) if (e := turn.accept(packet))]
        assert events and not any(e["transcript"] for e in events)
        expected = read(BASE / "demo.jsonl")[0]["target"]
        final = turn.finish()
        assert (
            final["source"]
            and final["prediction"] == expected
            and final["transcript"] is None
        )
        assert any(e["prediction"] == expected for e in events)
        zero = model.start(engine)
        silence = [e for p in blocks(bytes(32000)) if (e := zero.accept(p))]
        assert not any(e["source"] for e in [*silence, zero.finish()])
        print(
            json.dumps(
                {
                    "calls": count,
                    "total": sum(count.values()),
                    "demo": expected,
                    "silence": True,
                },
                indent=2,
            )
        )
    finally:
        engine.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for key in ("work", "second", "third", "model", "wav"):
        p.add_argument(key, type=Path)
    verify(p.parse_args())
