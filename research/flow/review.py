"""Round-trip the intended operation from a shuffled, text-only blind read."""

import json
import random
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
raw = [json.loads(x) for x in (here / "teacher.jsonl").read_text().splitlines()]
assert [r["i"] for r in raw] == list(range(64))
pairs = []
for r in raw:
    parts = r["raw"].splitlines()
    assert len(parts) == 2
    for text in parts:
        pairs.append((r["i"], text.strip()))
random.Random(507).shuffle(pairs)
if sys.argv[1] == "mask":
    for i, (_, text) in enumerate(pairs):
        print(i, text)
else:
    gold = json.loads((here / "pilot.json").read_text())
    blind = [
        s.split() for s in (here / "blind.txt").read_text().splitlines() if s.strip()
    ]
    assert len(blind) == 128
    items = []
    for i, ((j, text), (row, unit, stat, scope, before, after)) in enumerate(
        zip(pairs, blind, strict=True)
    ):
        assert int(row) == i
        original = gold[j]

        def result(key, original=original):
            x = original[key]
            return ",".join(str(t[1]) for t in x) if isinstance(x, list) else str(x)

        expected = [
            original["unit"],
            original["op"],
            original["scope"],
            result("before"),
            result("after"),
        ]
        actual = [unit, stat, scope, before, after]
        items.append(
            {
                "row": i,
                "graph": j,
                "text": text,
                "expected": expected,
                "actual": actual,
                "accepted": expected == actual,
            }
        )
    total = sum(t["accepted"] for t in items)
    print(
        json.dumps(
            {"passGate": total >= 103, "accepted": total, "total": 128, "items": items},
            ensure_ascii=False,
            indent=2,
        )
    )
