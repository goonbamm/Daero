"""Local, non-thinking Qwen3 measurement. Only send project-authored fixtures.

Reads JSON lines and emits timings with raw records for scoring. The Node
harness writes only timings and scores. No API service is used.
"""
import json
import sys
import time

from llama_cpp import Llama


def chat(messages):
    return "".join(
        "<|im_start|>" + m["role"] + "\n" + m["content"] + "<|im_end|>\n"
        for m in messages
    )


class MeasuredModel(Llama):
    """Record where the first real model evaluation starts on each turn."""

    first_offset = None

    def eval(self, tokens):
        if self.first_offset is None:
            self.first_offset = self.n_tokens
        super().eval(tokens)


def init_engine(path):
    return MeasuredModel(
        model_path=path, n_threads=4, n_threads_batch=4,
        n_ctx=2048, n_gpu_layers=0, verbose=False, seed=2026,
    )


def infer(engine, messages, prefix):
    # Qwen3 single-turn template, reasoning disabled. Public fixed system
    # tokens are the only reusable ones. Never retain another user's text.
    text = chat(messages) + "<|im_start|>assistant\n<think>\n\n</think>\n\n"
    if prefix:
        # Pin llama-cpp-python. Its generate() checks the prefix up to
        # n_tokens and evicts the remaining KV entries before suffix eval.
        engine.n_tokens = len(prefix)
    else:
        engine.reset()
    engine.first_offset = None
    start = time.perf_counter_ns()
    first = None
    lines = []
    partial = ""
    finish = None
    for event in engine.create_completion(
        prompt=text, stream=True, temperature=0, top_k=1, repeat_penalty=1.0,
        max_tokens=160, seed=2026, stop=["<|im_end|>"],
    ):
        choice = event["choices"][0]
        now = round((time.perf_counter_ns() - start) / 1e6, 1)
        if choice["finish_reason"]:
            finish = choice["finish_reason"]
        if choice["text"] and first is None:
            first = now
        partial += choice["text"]
        while "\n" in partial:
            line, partial = partial.split("\n", 1)
            if line.strip():
                lines.append([now, line])
    total = round((time.perf_counter_ns() - start) / 1e6, 1)
    if partial.strip():
        lines.append([total, partial])
    tokens = engine.tokenize(text.encode(), special=True)
    if tokens[:len(prefix)] != prefix or engine.first_offset != len(prefix):
        raise RuntimeError("Unexpected prefix reuse")
    result = {
        "firstTextMs": first, "doneMs": total, "lines": lines, "finish": finish,
        "promptTokens": len(tokens),
    }
    if prefix:
        result["cachedTokens"] = len(prefix)
    return result


def main():
    cache = {}
    for row in sys.stdin:
        request = json.loads(row)
        messages = request["messages"]
        system = chat(messages[:1]) if request.get("cache") else ""
        if system not in cache:
            engine = init_engine(sys.argv[1])
            prefix = engine.tokenize(system.encode(), special=True) if system else []
            if prefix:
                engine.eval(prefix)
            cache[system] = (engine, prefix)
        engine, prefix = cache[system]
        result = infer(engine, messages, prefix)
        print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
