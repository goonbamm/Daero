"""Validate the locked task matrix and check prompt overlap before scoring."""

import argparse
import hashlib
import json
from itertools import product
from pathlib import Path

import generate as gen

CPU = Path(__file__).parent / "cpu"


def matrix(path):
    examples = json.loads(path.read_text())
    keys = set(
        product(
            ["금액", "점수", "거리", "시간", "수량", "무게", "온도", "횟수"],
            ["sum", "mean", "min", "max"],
            ["all", "group"],
        )
    )
    assert len(examples) == len(keys) == 64
    prompts = set()
    for row in examples:
        keys.remove((row["unit"], row["op"], row["scope"]))
        prompts.add(gen.norm(gen.flow.tokens(row["text"])))
    assert not keys and len(prompts) == 64
    return examples, prompts


def audit(path, data, extra):
    _, prompts = matrix(path)
    reserved = gen.reserved()
    assert not prompts.intersection(reserved)
    info = {
        "fresh_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "unique": len(prompts),
        "reserved": len(reserved),
        "overlap_reserved": 0,
        "corpus": {},
    }
    for name, source, target in [
        ("train", data, 300000),
        ("valid", data, 4096),
        *((style, extra, 12288) for style in ["plain", "natural", "repeat"]),
    ]:
        h = hashlib.sha256()
        total = 0
        with (source / (name + ".jsonl")).open("rb") as f:
            for line in f:
                h.update(line)
                text = json.loads(line)["text"]
                assert gen.norm(gen.flow.tokens(text)) not in prompts, (name, total)
                total += 1
        assert total == target
        info["corpus"][name] = {"rows": total, "sha256": h.hexdigest(), "overlap": 0}
    return info


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path)
    p.add_argument("--extra", type=Path)
    p.add_argument(
        "--oracle",
        action="store_true",
        help="Emit known-correct graphs for testing the JS grader",
    )
    args = p.parse_args()
    path = CPU / "fresh.json"
    if args.oracle:
        data = [
            gen.flow.record(r["unit"], r["op"], int(r["scope"] == "group"))
            for r in matrix(path)[0]
        ]
    else:
        if not args.data or not args.extra:
            p.error("--data and --extra are required for an audit")
        data = audit(path, args.data, args.extra)
    print(json.dumps(data, ensure_ascii=False, indent=2))
