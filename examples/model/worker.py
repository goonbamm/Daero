"""Private, single-model worker. Only its parent process speaks this protocol."""
import json
import os
from queue import SimpleQueue
import re
import sys
from pathlib import Path
from threading import Event, Thread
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


def prompt_tokens(llm, system):
    prefix = ("<|im_start|>system\n" + system +
              "<|im_end|>\n<|im_start|>user\n")
    return llm.tokenize(prefix.encode(), special=True)


def engine(path, threads, system, guided=False, brief=False, fast=False, *,
           cache=None, dual=False, gpu_layers=0, selective=False):
    if gpu_layers < -1 or gpu_layers > 1024:
        raise ValueError("Invalid GPU layer count")
    if gpu_layers:
        from llama_cpp import llama_supports_gpu_offload
        if not llama_supports_gpu_offload():
            raise ValueError("Install a GPU-enabled build of llama-cpp-python")
    runtime = Llama
    if selective:
        if not guided or gpu_layers:
            raise ValueError("Selective grammar checks require guided CPU generation")
        from greedy import SelectiveLlama
        runtime = SelectiveLlama
    llm = runtime(model_path=path, n_threads=threads, n_threads_batch=threads,
                  n_ctx=2048 if guided else 4096, n_gpu_layers=gpu_layers, verbose=False, seed=23)
    tokens = prompt_tokens(llm, system)
    rewind = fast and llm.metadata.get("general.architecture") == "qwen3"
    if cache:
        from prefix import Prefix
        if not rewind or gpu_layers:
            raise ValueError("The optional prefix cache supports CPU Qwen3 only")
        cache.primary = Prefix.build(llm, tokens, cache, keep=dual)
    else:
        llm.eval(tokens)
    grammar = None
    if guided:
        grammar = LlamaGrammar.from_string(grammar_text(brief), verbose=False)
    # A full-attention Qwen3 can discard a suffix directly on its next
    # eval. Keep a snapshot for recurrent KV implementations and legacy runs.
    return llm, tokens, None if rewind else llm.save_state(), grammar


class Prompts:
    """One model and up to two fixed prefixes. Never snapshot user tokens."""

    def __init__(self, model, formulas, cache=None, *, outlines=False):
        self.active = False
        self.runners = {False: model}
        self.snapshots = {}
        if not (formulas or outlines):
            return
        if formulas and outlines:
            raise ValueError("Only one auxiliary decoder can be active")
        if outlines not in (True, False, "implicit"):
            raise ValueError("Unknown outline mode")
        auxiliary = ("implicit" if outlines == "implicit" else "outline") if outlines else "expression"
        llm, _, saved, _ = model
        self.snapshots[False] = cache.primary if cache else (
            saved if saved is not None else llm.save_state())
        secondary = prompt_tokens(llm, (HERE / (auxiliary + ".txt")).read_text().strip())
        rule = LlamaGrammar.from_string((HERE / (auxiliary + ".gbnf")).read_text(), verbose=False)
        llm.reset()
        if cache:
            from prefix import Prefix
            self.snapshots[True] = Prefix.build(llm, secondary, cache, keep=True)
        else:
            llm.eval(secondary)
            self.snapshots[True] = llm.save_state()
        self.active = True
        self.runners[True] = (llm, secondary, None if saved is None else self.snapshots[True], rule)

    def select(self, compact):
        runner = self.runners[compact]
        if self.active != compact:
            # Other architectures always restore in prepare/decode. Only a
            # fast-rewind model needs an explicit restore on a mode switch.
            if runner[2] is None:
                snapshot = self.snapshots[compact]
                if hasattr(snapshot, "install"):
                    if not snapshot.install(runner[0]):
                        runner[0].reset()
                        runner[0].eval(runner[1])
                else:
                    runner[0].load_state(snapshot)
            self.active = compact
        return runner


def restore(model):
    llm, prefix, state, _ = model
    if state is not None:
        llm.load_state(state)
    else:
        # Only retain the constant prefix. create_completion's suffix
        # evaluation trims the KV memory and refreshes the logits.
        if llm.n_tokens < len(prefix):
            llm.reset()
            llm.eval(prefix)
        llm.n_tokens = len(prefix)


def prepare(model, partial):
    """Evaluate one short provisional transcript without generating."""
    llm, _, state, _ = model
    tokens = llm.tokenize(partial.encode(), add_bos=False, special=False)
    if not tokens or len(tokens) > 80:
        return None
    restore(model)
    llm.eval(tokens)
    return tokens


def over_limit(line):
    # More than sixteen assignments cannot be accepted by the VM. Look only
    # at unquoted action separators, even in an unfinished string.
    if "=>" not in line or line.count(";") < 16:
        return False
    unquoted = re.sub(r'"(?:\\.|[^"\\])*(?:"|$)', '""', line)
    return len(unquoted.partition("=>")[2].rstrip().rstrip(";").split(";")) > 16


def decode(model, request, prepared=None, cancelled=None, *, formula=False, primer=b"", outline=False):
    llm, prefix, state, grammar = model
    # User text cannot inject chat control tokens.
    text = llm.tokenize(request.encode(), add_bos=False, special=False)
    if not prepared or text[:len(prepared)] != prepared:
        restore(model)
    # create_completion also checks the full token prefix. The suffix
    # below refreshes logits, even on a perfect transcript match.
    template = llm.metadata.get("tokenizer.chat_template", "")
    ending = b"<|im_end|>\n<|im_start|>assistant\n"
    if "enable_thinking" in template:
        ending += b"<think>\n\n</think>\n\n"
    suffix = llm.tokenize(ending + primer, add_bos=False, special=True)
    limit = 48 if formula else 96 if outline else 320
    if len(prefix) + len(text) + len(suffix) + limit > llm.n_ctx():
        raise ValueError("Request too long")
    segments = []
    line = ""
    for event in llm.create_completion(
        prompt=prefix + text + suffix, stream=True, max_tokens=limit,
        temperature=0, repeat_penalty=1.04, seed=23, grammar=grammar, stop=["<|im_end|>"],
    ):
        if cancelled is not None and cancelled.is_set():
            raise ValueError("Cancelled")
        choice = event["choices"][0]
        if choice["text"]:
            segments.append(choice["text"])
            parts = (line + choice["text"]).split("\n")
            line = parts[-1]
            if any(over_limit(part) for part in parts):
                raise ValueError("Too many actions")
            yield choice["text"]
            if (formula or outline) and "\n" in choice["text"]:
                return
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


def commands(jobs):
    """Read cancellation even while the inference loop is decoding.

    Only the private parent process can send jobs. Bytes on stdout always
    belong to the oldest job until its terminal message has been emitted.
    """
    last, flag = None, None
    try:
        for row in sys.stdin:
            job = json.loads(row)
            if "cancel" in job:
                if flag is not None and last == job["cancel"]:
                    flag.set()
                continue
            last, flag = job.get("id"), Event()
            jobs.put((job, flag))
    finally:
        jobs.put(None)


def main():
    start = time.monotonic()
    init = json.loads(sys.stdin.readline())
    guided = init.get("guided", False)
    brief = init.get("brief", False)
    name = "brief" if brief else "designer" if init.get("designer") else "compact"
    outlines = guided and not brief and init.get("outlines", False)
    formulas = guided and not brief and not outlines and init.get("formulas", False)
    system = (HERE / (name + ".txt")).read_text().strip() if guided else init["system"]
    cache_dir = os.environ.get("GENLET_PREFIX_CACHE")
    cache = None
    if cache_dir:
        from prefix import Cache
        from llama_cpp import __version__
        cache = Cache(cache_dir, sys.argv[1], int(sys.argv[2]), __version__)
    layers = int(os.environ.get("GENLET_GPU_LAYERS", "0"))
    selective = os.environ.get("GENLET_GREEDY_CHECK") == "1"
    model = engine(sys.argv[1], int(sys.argv[2]), system, guided, brief, fast=True,
                   cache=cache, dual=formulas or outlines, gpu_layers=layers, selective=selective)
    prompts = Prompts(model, formulas, cache, outlines=outlines)
    scopes = {}
    if init.get("focused"):
        if outlines != "implicit":
            raise ValueError("Focused generation requires the inline language")
        from focus import build
        scopes = build()
    send(ready=True, cached=len(model[1]), formulaCached=len(prompts.runners[True][1]) if formulas else 0,
         outlineCached=len(prompts.runners[True][1]) if outlines else 0,
         restored=cache.hits if cache else 0, reusedModelId=bool(cache and cache.reused_id),
         gpuLayers=layers, greedyCheck=selective,
         setupMs=round((time.monotonic() - start) * 1000))
    jobs = SimpleQueue()
    Thread(target=commands, args=(jobs,)).start()
    staged = None
    while (item := jobs.get()) is not None:
        job, cancelled = item
        previous, staged = staged, None
        try:
            if cancelled.is_set():
                raise ValueError("Cancelled")
            formula = bool(formulas and job.get("formula"))
            outline = bool(outlines and job.get("outline"))
            compact = formula or outline
            runner = prompts.select(compact)
            scope = {}
            if "scope" in job:
                if not outline or not isinstance(job["scope"], str):
                    raise ValueError("Invalid scope")
                # A restriction only concerns generation. Never change the
                # shared prefix or the grammar for any subsequent request.
                runner = (*runner[:3], scopes[job["scope"]])
                scope = {"scope": job["scope"]}
            if "prepare" in job:
                tokens = prepare(runner, job["prepare"])
                staged = (compact, tokens) if tokens else None
                send(prepared=bool(tokens))
                continue
            reuse = previous and previous[0] == compact and job.get("reuse")
            for token in decode(runner, job["text"], previous[1] if reuse else None,
                                cancelled, formula=formula, outline=outline):
                send(token=token, **scope)
            send(done=True, **scope)
        except (RuntimeError, ValueError, TypeError, KeyError):
            send(error=True)


if __name__ == "__main__":
    main()
