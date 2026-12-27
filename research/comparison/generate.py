"""Raw decode pilot. Only send the user's goal and the format's fixed instructions."""
import hashlib
import json
from pathlib import Path
import sys
from time import perf_counter

from llama_cpp import Llama, __version__

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "examples" / "model"))
from prefix import Prefix
from worker import prompt_tokens

def row(**kw):
    print(json.dumps(kw, ensure_ascii=False), flush=True)

def elapsed(start):
    return round(1000 * (perf_counter() - start), 2)

def main():
    weights = Path(sys.argv[1])
    if sys.argv[2:] not in ([], ["--v7"]):
        raise ValueError("usage: generate.py MODEL_PATH [--v7]")
    data = (HERE / ("pilot7.json" if "--v7" in sys.argv[2:] else "pilot.json")).read_bytes()
    pilot = json.loads(data)
    with weights.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    start = perf_counter()
    llm = Llama(model_path=str(weights), n_threads=2, n_threads_batch=2,
                n_ctx=2048, n_gpu_layers=0, seed=23, verbose=False)
    assert llm.metadata.get("general.architecture") == "qwen3"
    row(weights=weights.name, sha256=digest, version=__version__, threads=2,
        cases=hashlib.sha256(data).hexdigest(), load=elapsed(start))
    suffix = llm.tokenize(b"<|im_end|>\n<|im_start|>assistant\n", add_bos=False, special=True)
    cached = {}
    for name, (syntax, example) in pilot["formats"].items():
        start = perf_counter()
        system = "\n".join([pilot["instruction"], syntax, "Example request:",
                            pilot["example"], "Example answer:", example])
        tokens = prompt_tokens(llm, system)
        cached[name] = Prefix.build(llm, tokens, None, True)
        row(arm=name, tokens=len(tokens), setup=elapsed(start))
    # Rotate the starting system to balance position. No requests are reused.
    order = list(cached)
    for i, goal in enumerate(pilot["goals"]):
        for name in order[i:] + order[:i]:
            prefix = cached[name]
            if not prefix.install(llm):
                raise RuntimeError("Cannot restore the fixed instruction prefix")
            start = perf_counter()
            text = llm.tokenize(goal["text"].encode(), add_bos=False, special=False)
            prompt = prefix.tokens + text + suffix
            assert len(prompt) + 320 < llm.n_ctx()
            raw, first, reason = "", None, None
            stream = llm.create_completion(prompt=prompt, max_tokens=320, stream=True,
                      temperature=0, repeat_penalty=1.04, seed=23, stop=["<|im_end|>"])
            try:
                for event in stream:
                    choice = event["choices"][0]
                    if choice["text"] and first is None:
                        first = elapsed(start)
                    raw += choice["text"]
                    if elapsed(start) >= 240000:
                        reason = "timeout"
                        break
                    reason = choice["finish_reason"]
            finally:
                stream.close()
            done = elapsed(start)
            row(arm=name, goal=goal["id"], first=first, done=done, finish=reason,
                retokenized=len(llm.tokenize(raw.encode(), add_bos=False, special=False)), raw=raw)
    llm.close()

if __name__ == "__main__":
    main()
