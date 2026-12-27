"""Paired time to first generated text, with and without a partial prompt."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

HERE = Path(__file__).resolve().parent
MODEL = HERE.parent.parent / "examples" / "model"
sys.path.insert(0, str(MODEL))
from worker import decode, engine, prepare


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("--threads", type=int, default=2)
    args = parser.parse_args()
    script = (HERE / "prompts.jsonl").read_text().splitlines()
    script += (HERE / "holdout.jsonl").read_text().splitlines()
    instructions = (MODEL / "compact.txt").read_text().strip()
    start = time.monotonic()
    runner = engine(str(args.model), args.threads, instructions, True)
    print(json.dumps({"model": args.model.name, "threads": args.threads,
                      "instructionHash": hashlib.sha256(instructions.encode()).hexdigest(),
                      "grammarHash": hashlib.sha256((MODEL / "program.gbnf").read_bytes()).hexdigest(),
                      "cached": len(runner[1]), "loadMs": round((time.monotonic()-start)*1000,1)}), flush=True)
    for i, line in enumerate(script):
        task = json.loads(line)
        text = task["request"]
        words = text.split()
        partial = " ".join(words[:len(words)*2//3])
        tokens = runner[0].tokenize(text.encode(), add_bos=False, special=False)
        row = {"id": task["id"], "words": len(words), "partial": partial, "tokens": len(tokens)}
        for strategy in (["early", "wait"] if i % 2 else ["wait", "early"]):
            prefetched = None
            if strategy == "early":
                start = time.monotonic()
                prefetched = prepare(runner, partial)
                row["workMs"] = round((time.monotonic() - start)*1000, 1)
                row["cached"] = len(prefetched) if prefetched and tokens[:len(prefetched)] == prefetched else 0
            start = time.monotonic()
            chunks = decode(runner, text, prefetched)
            first = next(chunks)
            row[strategy + "Ms"] = round((time.monotonic() - start)*1000, 1)
            row[strategy] = first
            chunks.close()
        print(json.dumps(row, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
