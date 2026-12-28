"""Turn only the released Flow training stream into partial factor labels."""

import hashlib
import itertools
import json
import sys
from collections import Counter
from pathlib import Path

FOLDER = Path(__file__).resolve().parent
sys.path.insert(0, str(FOLDER.parents[1] / "flow"))
import data
from augment import augment

TARGETS = {
    "unit": ["금액", "점수", "거리", "시간", "수량", "무게", "온도", "횟수"],
    "metric": ["sum", "mean", "min", "max", "count"],
    "scope": ["all", "group"],
    "filter": ["ge", "gt", "le", "lt"],
}


def phrases():
    groups = json.loads((FOLDER / "phrases.json").read_bytes())
    assert groups.keys() == TARGETS.keys()
    rows, seen = [], set()
    for k, names in TARGETS.items():
        assert set(groups[k]) == set(names)
        for key in names:
            part = groups[k][key]
            assert len(part) == 18
            for text in part:
                short = "".join(text.lower().split())
                assert short not in seen and 1 < len(text) <= 32, text
                assert short.count("#") == int(k == "filter") and not any(
                    c.isdigit() for c in short
                )
                seen.add(short)
                rows.append([text, {k: [key] if k == "metric" else key}])
    return rows


def supervision(graph):
    ops = [n["op"] for n in graph]
    assert data.allowed(graph)
    if ops[15] not in ("insert", "append"):
        return {"record": False}
    out = {"record": True}
    inputs = [n["unit"] for n in graph if n["op"] == "input"]
    if len(inputs) == 1 and inputs[0] in TARGETS["unit"]:
        out["unit"] = inputs[0]
    metrics = [n for n in graph if n["op"] in TARGETS["metric"]]
    scopes = {n["scope"] for n in metrics}
    assert metrics and len(scopes) == 1
    out["scope"] = scopes.pop()
    out["metric"] = [n["op"] for n in metrics]
    tests = [op for op in ops if op in TARGETS["filter"]]
    if len(tests) == 1:
        out["filter"] = tests[0]
    return out


def training():
    h = hashlib.sha256()
    labels, lengths = [], Counter()
    for text, graph in itertools.chain(
        data.training("teacher", 20480, 403), augment(12288, 803)
    ):
        h.update((json.dumps(text, ensure_ascii=False) + "\n").encode())
        y = supervision(graph)
        lengths.update(y.keys())
        labels.append([text, y])
    assert len(labels) == 32768
    return {
        "released": labels,
        "fragments": phrases(),
        "labels": TARGETS,
        "source": {
            "texts": h.hexdigest(),
            "rows": len(labels),
            "supervision": dict(lengths),
        },
    }


if __name__ == "__main__":
    print(json.dumps(training(), ensure_ascii=False, separators=(",", ":")))
