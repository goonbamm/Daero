"""Exploratory free requests. Do not give the author a task catalog or a rubric."""
import argparse
import hashlib
import json
from pathlib import Path
import random
from llama_cpp import Llama, LlamaGrammar

TOPICS = ["학교", "공방", "자취", "여행", "이웃", "동아리", "운동", "식당", "가족", "산책", "공연", "장보기"]
SYSTEM = """Write just ONE user's natural informal Korean voice request. Invent an everyday problem in the supplied setting. The speaker wants a small interactive tool on a phone to solve it. They will use their own information. No internet, device sensors, real people, professional advice or outside services. State just the problem or goal, in the first person, in one short sentence. Do not describe the solution, controls, code or an app. Use everyday Korean (반말). Reply ONLY with the Korean utterance."""

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--threads", type=int, default=1)
    parser.add_argument("--dir", type=Path, required=True)
    args = parser.parse_args()
    folder = args.dir
    seed = int((folder / "seed").read_text()) ^ 178134
    model = Llama(model_path=args.model, n_threads=args.threads, n_threads_batch=args.threads,
                  n_ctx=1536, verbose=False, seed=113)
    rng = random.Random(seed)
    file = folder / "open.jsonl"
    with file.open("x") as fd:
        for i, topic in enumerate(TOPICS):
            cue = (f"<|im_start|>system\n{SYSTEM}<|im_end|>\n"
                   f"<|im_start|>user\n{topic}<|im_end|>\n<|im_start|>assistant\n")
            grammar = LlamaGrammar.from_string(r'root ::= [가-힣] [가-힣 0-9,]* [.?]', verbose=False)
            writing = rng.getrandbits(31)
            result = model.create_completion(prompt=cue, temperature=0.77, seed=writing,
                                             grammar=grammar, max_tokens=80, stop=["<|im_end|>", "\n"])
            text = " ".join(result["choices"][0]["text"].split())
            row = dict(id="o%02d" % (i+1), topic=topic, writing=writing, request=text)
            print(json.dumps(row,ensure_ascii=False), file=fd, flush=True)
    print(file.name, hashlib.sha256(file.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
