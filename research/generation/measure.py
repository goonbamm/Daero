"""Collect program tokens from public fixtures only. No network or microphone."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "examples" / "model"))
from worker import decode, engine, grammar_text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--ids", nargs="+")
    parser.add_argument("--wishes", action="store_true", help="use the goal-only corpus")
    parser.add_argument("--designer", action="store_true", help="use goal-first instructions and fast rewind")
    parser.add_argument("--transfer", action="store_true", help="use the transfer corpus")
    parser.add_argument("--guided", action="store_true")
    parser.add_argument("--brief", action="store_true")
    parser.add_argument("--holdout", action="store_true")
    parser.add_argument("--stories", action="store_true")
    args = parser.parse_args()
    text = subprocess.check_output([
        "node", "--input-type=module", "-e",
        "import {instructions} from './program-model.js';process.stdout.write(instructions)"
    ], cwd=ROOT).decode()
    sample = HERE.parent / "goals" / "wishes.jsonl" if args.wishes else HERE / "prompts.jsonl"
    if args.transfer:
        sample = HERE.parent / "goals" / "transfer.jsonl"
    script = sample.read_text().splitlines()
    if args.holdout:
        script.extend((HERE / "holdout.jsonl").read_text().splitlines())
    if args.stories:
        script.extend((HERE / "stories.jsonl").read_text().splitlines())
    extra = {}
    if args.guided or args.brief or args.designer:
        directory = ROOT / "examples" / "model"
        name = "designer.txt" if args.designer else "brief.txt" if args.brief else "compact.txt"
        text = (directory / name).read_text().strip()
        extra = {"grammarHash": hashlib.sha256(grammar_text(args.brief).encode()).hexdigest()}
    start = time.monotonic()
    runner = engine(str(args.model), args.threads, text, args.guided or args.brief or args.designer,
                    args.brief, fast=args.designer)
    print(json.dumps({"model": args.model.name, **extra,
                      "instructionHash": hashlib.sha256(text.encode()).hexdigest(),
                      "threads": args.threads, "cached": len(runner[1]),
                      "loadMs": round((time.monotonic() - start) * 1000, 1)}), flush=True)
    for line in script:
        case = json.loads(line)
        if args.ids and case["id"] not in args.ids:
            continue
        times = []
        first = None
        raw = ""
        status = "ok"
        start = time.monotonic()

        def elapsed():
            return round((time.monotonic() - start) * 1000, 1)

        try:
            for chunk in decode(runner, case["request"]):
                now = elapsed()
                if first is None:
                    first = now
                raw += chunk
                times.extend([now] * chunk.count("\n"))
        except (ValueError, RuntimeError, TypeError, KeyError):
            status = "interrupted"
        done = elapsed()
        if raw and not raw.endswith("\n"):
            times.append(done)
        result = {"id": case["id"], "status": status,
                  "firstMs": first, "doneMs": done, "linesMs": times, "text": raw}
        print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
