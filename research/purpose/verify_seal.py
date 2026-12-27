"""Audit draw and writer selection from raw outputs with Python alone.

No tokenizer, model, runtime, display or network needed.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
from random import Random

from draw import draw
from transfer import briefs
from write_cases import read_lines, validate

HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dir", type=Path, default=HERE / "corpus")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    base=args.dir
    seed=int((base / "seed").read_text())
    index = draw(seed)
    index['third'] = briefs(int((base / "third.seed").read_text()))
    index['validation'] = briefs(int((base / "validation.seed").read_text()), 'validation')
    files=["seed","open.jsonl","third.seed","validation.seed"]
    counts=[]
    for key,cases in index.items():
        assert read_lines(base / (key + ".briefs")) == cases
        attempts=read_lines(base / (key + ".attempts"))
        assert len(cases)==len(attempts)==40
        counts.append(sum(len(a) for a in attempts))
        selected=[validate(row,attempts[i]) for i,row in enumerate(cases)]
        assert read_lines(base / (key + ".jsonl")) == selected
        for extension in (".briefs",".attempts",".jsonl"):
            files.append(key+extension)
    rng=Random(seed^178134)
    extras=read_lines(base / "open.jsonl")
    assert len(extras)==12
    for i,row in enumerate(extras):
        assert row["writing"]==rng.getrandbits(31)
        assert row["id"]=="o%02d"%(i+1)
    checks={key:sha256((base/key).read_bytes()).hexdigest() for key in sorted(files)}
    if args.check:
        assert checks==json.loads((HERE/"commitments.json").read_text())
        print("Sealed data OK, writer completions",counts)
    else:
        print(json.dumps(checks,indent=2))


if __name__=="__main__":
    main()
