"""Alternate greedy samplers on one resident CPU, with one pair per request.

This isolates worker decode. It excludes process startup, mode switches,
network, recognition, rendering and the functional checks in the browser.
The fourth field of each record (ttft) and total/check are seconds.
"""
import argparse
import json
import os
from pathlib import Path
import statistics
import sys
import time

from llama_cpp import Llama, __version__

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "examples" / "model"))
import worker
from prefix import Cache

PAIRS = [
    (True, "How much soil fills this rectangular planter?"),
    (False, "원뿔 모양 틀 하나에 들어가는 재료의 무게가 궁금해."),
    (False, "How much energy will a production line need for 429 lamps?"),
    (False, "반원 모양 연못의 둥근 부분에만 줄을 두르려면 길이가 얼마나 될까?"),
    (False, "Which of my pen pals still has a postcard album I lent them?"),
]


def run(runner, text, formula, fast):
    llm = runner[0]
    original = llm.sample
    factory = llm._init_sampler
    timings = []

    def timed(*args, **options):
        start = time.perf_counter()
        result = original(*args, **options)
        timings.append((time.perf_counter() - start) * 1000)
        return result

    if not fast:
        llm._init_sampler = Llama._init_sampler.__get__(llm)
    llm.sample = timed
    emitted = []
    ttft = None
    start = time.perf_counter()
    try:
        for chunk in worker.decode(runner, text, formula=formula):
            if ttft is None:
                ttft = time.perf_counter() - start
            emitted.append(chunk)
    finally:
        llm._init_sampler = factory
        llm.sample = original
    elapsed = time.perf_counter() - start
    return dict(formula=formula, fast=fast, ttft=ttft, total=elapsed, steps=len(timings),
                filtered=getattr(llm._sampler, "retries", None), check=sum(timings) / 1000,
                mean=statistics.mean(timings), raw="".join(emitted))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("weights", help="Qwen3-4B-Instruct-2507-Q4_K_M.gguf")
    parser.add_argument("--reverse", action="store_true", help="invert the order within each pair")
    args = parser.parse_args()
    cache = Cache(os.environ.get("GENLET_PREFIX_CACHE"), args.weights, 2, __version__)
    model = worker.engine(args.weights, 2, (worker.HERE / "designer.txt").read_text().strip(),
                          True, fast=True, cache=cache, dual=True, selective=True)
    prompts = worker.Prompts(model, True, cache)
    print("Restored prefixes", cache.hits, file=sys.stderr)
    for i, (formula, text) in enumerate(PAIRS):
        runner = prompts.select(formula)
        modes = [False, True] if (i + args.reverse) % 2 == 0 else [True, False]
        pair = []
        for fast in modes:
            row = run(runner, text, formula, fast)
            print(json.dumps(dict(i=i, **row), ensure_ascii=False), flush=True)
            pair.append(row)
        if (pair[0]["raw"], pair[0]["steps"]) != (pair[1]["raw"], pair[1]["steps"]):
            raise RuntimeError("Output changed in pair " + str(i))


if __name__ == "__main__":
    main()
