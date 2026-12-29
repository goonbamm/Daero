"""Single development timing run. Only time the predeclared eligible candidate."""

import argparse
import gzip
import json
import platform
import sys
from importlib.metadata import version
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from common import BASE, read, sha

# isort: split
from bench import trace
from crosscheck.live_check import Crosscheck
from features import blocks, load
from replay import file_hash
from stream import Engine

OLD = ROOT.parent / "scope"


class Only:
    def __init__(self, model_dir, variant):
        self.model = Crosscheck(variant)
        self.engine = Engine(model_dir, direct_only=variant == "A")

    def start(self, mode):
        assert mode == "check" + self.model.variant
        return self.model.start(self.engine)


def run(a):
    assessment = ROOT / "results/assessment.json"
    evidence = json.loads(assessment.read_text())
    selected = evidence["selected"]
    if not selected or not evidence["eligibleForTiming"][selected]:
        raise ValueError("No eligible comparison to time")
    mode = "check" + selected
    prior = OLD / "results/runs.jsonl.gz"
    with gzip.open(prior) as f:
        ordering = [(r["id"], r["sha256"]) for r in map(json.loads, f)]
    assert len(ordering) == len({k for k, _ in ordering}) == 180
    assert {d["id"] for d in read(OLD / "data/holdout.jsonl")} == {
        k for k, _ in ordering
    }
    config = {
        "development": True,
        "variant": selected,
        "sourceOrderHash": file_hash(prior),
        "python": platform.python_version(),
        "dependencies": {
            k: version(k) for k in ("kaldi-native-fbank", "numpy", "onnxruntime")
        },
        "inputs": {
            str(p.relative_to(BASE)): file_hash(p)
            for p in [
                assessment,
                ROOT / "live_check.py",
                ROOT / "compare.py",
                ROOT / "measure.py",
                BASE / "zipstream.py",
                BASE / "bench.py",
                BASE / "grade.mjs",
                ROOT.parent / "judge.mjs",
                OLD / "data/holdout.jsonl",
                ROOT.parent / "agreement/consensus.py",
            ]
        },
        "zipformer": {
            p.name: file_hash(p) for p in sorted(a.zipformer.glob("*.int8.onnx"))
        },
    }
    a.output.mkdir(exist_ok=False)
    (a.output / "environment.json").write_text(json.dumps(config, indent=2) + "\n")
    model = Only(a.zipformer, selected)
    try:
        trace(model, mode, list(blocks(load(a.wav / "example.wav"))))
        with (a.output / "runs.jsonl").open("x", encoding="utf8") as f:
            for i, (key, digest) in enumerate(ordering, 1):
                pcm = load(a.wav / (key + ".wav"))
                assert sha(pcm) == digest
                packets = list(blocks(pcm))
                result = trace(model, mode, packets)
                assert (result["decode"] > 0) == (selected == "B")
                assert all(e["transcript"] is None for e in result["events"])
                row = {
                    "id": key,
                    "sha256": digest,
                    "stop": len(packets) * 80,
                    "duration": len(pcm) / 32,
                    "runs": [result],
                }
                print(
                    json.dumps(row, separators=(",", ":"), ensure_ascii=False),
                    file=f,
                    flush=True,
                )
                if i % 30 == 0:
                    print(i, flush=True)
    finally:
        model.engine.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k in ("zipformer", "wav", "output"):
        p.add_argument(k, type=Path)
    run(p.parse_args())
