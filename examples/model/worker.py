"""Private, single-model worker. Only its parent process speaks this protocol."""
import json
import os
import sys
from pathlib import Path
import time

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
from llama_cpp import Llama, LlamaGrammar

HERE = Path(__file__).resolve().parent


def send(**values):
    print(json.dumps(values, ensure_ascii=False), flush=True)


def grammar_text(brief=False):
    rules = (HERE / "program.gbnf").read_text()
    if brief:
        shared = rules[rules.index("button ::="):]
        return (HERE / "brief.gbnf").read_text() + shared
    return rules


def engine(path, threads, system, guided=False, brief=False):
    llm = Llama(model_path=path, n_threads=threads, n_threads_batch=threads,
                n_ctx=2048 if guided else 4096, n_gpu_layers=0, verbose=False, seed=23)
    prefix = ("<|im_start|>system\n" + system +
              "<|im_end|>\n<|im_start|>user\n")
    tokens = llm.tokenize(prefix.encode(), special=True)
    llm.eval(tokens)
    grammar = None
    if guided:
        grammar = LlamaGrammar.from_string(grammar_text(brief), verbose=False)
    return llm, tokens, llm.save_state(), grammar


def prepare(model, partial):
    """Evaluate one short provisional transcript without generating."""
    llm, _, state, _ = model
    tokens = llm.tokenize(partial.encode(), add_bos=False, special=False)
    if not tokens or len(tokens) > 80:
        return None
    llm.load_state(state)
    llm.eval(tokens)
    return tokens


def decode(model, request, prepared=None):
    llm, prefix, state, grammar = model
    # User text cannot inject chat control tokens.
    text = llm.tokenize(request.encode(), add_bos=False, special=False)
    if not prepared or text[:len(prepared)] != prepared:
        llm.load_state(state)
    # create_completion also checks the full token prefix. The suffix
    # below refreshes logits, even on a perfect transcript match.
    template = llm.metadata.get("tokenizer.chat_template", "")
    ending = b"<|im_end|>\n<|im_start|>assistant\n"
    if "enable_thinking" in template:
        ending += b"<think>\n\n</think>\n\n"
    suffix = llm.tokenize(ending, add_bos=False, special=True)
    if len(prefix) + len(text) + len(suffix) + 320 > llm.n_ctx():
        raise ValueError("Request too long")
    segments = []
    for event in llm.create_completion(
        prompt=prefix + text + suffix, stream=True, max_tokens=320,
        temperature=0, repeat_penalty=1.04, seed=23, grammar=grammar, stop=["<|im_end|>"],
    ):
        choice = event["choices"][0]
        if choice["text"]:
            segments.append(choice["text"])
            yield choice["text"]
            if len(segments) >= 28:
                tail = "".join(segments[-28:])
                if len(tail) >= 24 and tail[-12:] == tail[-24:-12]:
                    # Only abort on a third copy. Numbers and repeated letters
                    # in an individual initial array are legal.
                    full = "".join(segments)
                    if len(full) >= 36 and full[-36:] == tail[-12:] * 3:
                        raise ValueError("Repetitive generation")
        finish = choice["finish_reason"]
        if finish == "stop":
            return
        if finish is not None:
            raise ValueError("Truncated generation")
    raise ValueError("Missing stop")


def main():
    start = time.monotonic()
    init = json.loads(sys.stdin.readline())
    guided = init.get("guided", False)
    brief = init.get("brief", False)
    system = (HERE / ("brief.txt" if brief else "compact.txt")).read_text().strip() if guided else init["system"]
    model = engine(sys.argv[1], int(sys.argv[2]), system, guided, brief)
    send(ready=True, cached=len(model[1]), setupMs=round((time.monotonic() - start) * 1000))
    staged = None
    for row in sys.stdin:
        previous, staged = staged, None
        try:
            job = json.loads(row)
            if "prepare" in job:
                staged = prepare(model, job["prepare"])
                send(prepared=bool(staged))
                continue
            for token in decode(model, job["text"], previous if job.get("reuse") else None):
                send(token=token)
            send(done=True)
        except (RuntimeError, ValueError, TypeError, KeyError):
            send(error=True)


if __name__ == "__main__":
    main()
