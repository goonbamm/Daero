"""Re-run prompt length and math-only ablations. Synthetic fixtures only."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

HERE = Path(__file__).resolve().parent
MODEL = HERE.parents[1] / "examples" / "model"
sys.path.insert(0, str(MODEL))

from worker import decode, engine, grammar_text
from llama_cpp import LlamaGrammar


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("mode", choices=["short", "formula", "combined"])
    parser.add_argument("--threads", type=int, default=2)
    args = parser.parse_args()
    formula = args.mode != "short"
    primer = b"answer=" if args.mode == "combined" else b""
    if formula:
        grammar = (MODEL / "expression.gbnf").read_text()
        file = HERE / "combined.txt" if primer else MODEL / "expression.txt"
        fixtures = [HERE / "formulas.jsonl"]
    else:
        rules = grammar_text()
        grammar = (HERE / "short.gbnf").read_text() + "\n" + rules[rules.index("grid ::="):]
        file = HERE / "short.txt"
        fixtures = [HERE.parent / "generation" / (name + ".jsonl")
                    for name in ("prompts", "holdout")] + [HERE / "wishes.jsonl"]
    system = file.read_text().strip()
    start = time.monotonic()
    base = engine(str(args.model), args.threads, system, True, fast=True)
    runner = (*base[:3], LlamaGrammar.from_string(grammar, verbose=False))

    def elapsed():
        return round((time.monotonic() - start) * 1000, 1)

    def digest(s):
        return hashlib.sha256(s.encode()).hexdigest()

    print(json.dumps(dict(model=args.model.name, threads=args.threads,
                          cached=len(base[1]), loadMs=elapsed(),
                          grammarHash=digest(grammar), instructionHash=digest(system))), flush=True)
    for fixture in fixtures:
        for case in map(json.loads, fixture.read_text().splitlines()):
            first = None
            raw = ""
            status = "ok"
            times = []
            start = time.monotonic()
            try:
                for i, chunk in enumerate(decode(runner, case["request"],
                                                 formula=formula, primer=primer)):
                    now = elapsed()
                    if first is None:
                        first = now
                    raw += chunk
                    times.extend([now] * chunk.count("\n"))
                    if formula and i > 39:
                        raise ValueError("Too long")
            except (RuntimeError, ValueError, TypeError, KeyError):
                status = "interrupted"
            done = elapsed()
            if raw and not raw.endswith("\n"):
                times.append(done)
            result = dict(id=case["id"], status=status, firstMs=first,
                          doneMs=done, text=raw.strip() if formula else raw)
            if not formula:
                result["linesMs"] = times
            print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
