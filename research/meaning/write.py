"""Ask a local model for the phrasing of unseen prompts, one attempt each."""
import argparse
from hashlib import sha256
from pathlib import Path
import json
import random

HERE = Path(__file__).resolve().parent
MODEL = '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597'
SEED = 459341
SYSTEM = """친구한테 말하듯 한 가지 궁금한 점을 한국어 한 문장으로 물어봐. 네가 수첩에 직접 적어둔 내용에서 알아내고 싶은 결과야. 주어진 뜻, 숫자, 경계 포함 여부와 낱말을 그대로 유지하되 일상적인 말투로 해. 앱이나 입력 방법을 말하지 마. 다른 조건을 추가하거나 답을 쓰면 안 돼. 한국어 질문만 써."""
VERB = dict(list="목록", count="몇 개인지", mean="평균", min="가장 낮은 값", max="가장 높은 값", sum="합계")
SIGN = {"=": "", ">": "초과", "<": "미만", ">=": "이상", "<=": "이하"}
STYLES = ["F3", "M5", "F5", "M3", "F5", "M3", "F3", "M5"]


def draw():
    rows = [json.loads(x) for x in (HERE / "briefs.jsonl").read_text().splitlines()]
    randomizer = random.Random(SEED)
    for i, item in enumerate(rows):
        task = item["query"]
        filters = []
        for p in task["where"]:
            suffix = "" if p["cmp"] == "=" else item["unit"] + " " + SIGN[p["cmp"]]
            filters.append(p["column"] + " " + p["value"] + suffix)
        result = ((task["target"] or "") + " " + VERB[task["op"]]).strip()
        seed = randomizer.randrange(2**30)
        speaker = STYLES[i % len(STYLES)]
        order = randomizer.choice(["먼저", "나중에", "자연스럽게"])
        style = " 조건의 항목명은 생략하고 값이 드러나도록 쉽게 말해." if item["stratum"] == "modifier" else ""
        request = (f"내 수첩에 적은 것 — {item['situation']}\n"
                   f"조건 — {', '.join(filters)}\n"
                   f"알고 싶은 것 — {result}\n"
                   f"조건을 {order} 말해.{style}")
        yield dict(id=item["id"], stratum=item["stratum"], speaker=speaker,
                   seed=seed, query=task), request


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", type=Path)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if args.check:
        rows = list(map(json.loads, args.output.read_text().splitlines()))
        for item in rows:
            assert isinstance(item.pop("request"), str)
        assert len(rows) == 40 and rows == [v for v, _ in draw()]
    else:
        if not args.model or not args.model.is_file():
            p.error("Expected a local Qwen3-4B-Instruct-2507 Q4_K_M file")
        h = sha256()
        with args.model.open("rb") as file:
            for part in iter(lambda: file.read(2**22), b""):
                h.update(part)
        if h.hexdigest() != MODEL:
            p.error("Unexpected model digest")
        from llama_cpp import Llama, LlamaGrammar
        llm = Llama(model_path=str(args.model), n_threads=3, n_threads_batch=3,
                    n_ctx=1024, verbose=False, seed=2412)
        with args.output.open("x", encoding="utf-8") as f:
            for item, text in draw():
                prompt = (f"<|im_start|>system\n{SYSTEM}<|im_end|>\n"
                          f"<|im_start|>user\n{text}<|im_end|>\n<|im_start|>assistant\n")
                grammar = LlamaGrammar.from_string(r'root ::= [가-힣0-9] [가-힣0-9 .,]* [?]', verbose=False)
                answer = llm.create_completion(prompt=prompt, temperature=0.7, seed=item["seed"],
                                               grammar=grammar, max_tokens=74,
                                               stop=["<|im_end|>", "\n"])
                item["request"] = " ".join(answer["choices"][0]["text"].split())
                print(json.dumps(item, ensure_ascii=False), file=f, flush=True)
                print(item["id"], flush=True)
    print(sha256(args.output.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
