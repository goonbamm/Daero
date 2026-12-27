"""Open-ended follow-up to open.py. A writer sees a setting, not a list
of possible tasks, operations, examples, evaluation code or model outputs.
Use the first completion even if it doesn't conform to the instruction.
"""
import argparse
import hashlib
import json
from pathlib import Path
import random

PLACES = [
    "빵집", "미술 동아리", "도서관", "아파트", "여행 모임", "수영장",
    "농장", "대학원", "창고", "가족 캠핑", "카페", "농구부",
    "시골집", "극장", "텃밭", "공동 구매", "서점", "봉사 모임",
    "밴드 연습실", "생활비", "옷장", "방과후 교실", "작업실", "독서실",
]
SYSTEM = """혼자 종이 공책과 연필만으로 해결할 수 있는 작은 고민 한 가지를 만들어 주세요. 주어진 상황에서 내가 이미 아는 정보를 공책에 직접 적어 둡니다. 적은 것만 보고 뭔가 알아내거나 결정하는 데 도움이 필요해요. 이때 나는 무엇을 하고 싶은 걸까요?
일상적인 한국어 반말 한 문장으로 내 입장에서 원하는 결과만 구체적으로 말하세요. 해결 방법이나 앱 기능은 쓰지 마세요. 외부의 정보, 인터넷, 자동 측정이나 알림이 필요한 문제는 피하세요. 지시문을 따라 말하거나 설명을 붙이지 마세요."""
SEED = 9677831


def assignments():
    rng = random.Random(SEED)
    for i, place in enumerate(PLACES, start=1):
        yield {"id": f"n{i:02}", "setting": place, "seed": rng.getrandbits(31)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dir", type=Path, default=Path(__file__).resolve().parent / "corpus")
    parser.add_argument("--model", type=Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    path = args.dir / "paper.jsonl"
    if args.check:
        records = [json.loads(line) for line in path.read_text().splitlines()]
        for record in records:
            assert isinstance(record.pop("request"), str)
        assert records == list(assignments())
    else:
        from llama_cpp import Llama, LlamaGrammar
        if not args.model:
            parser.error("Specify a local Qwen3-4B-Instruct-2507 Q4_K_M model")
        llm = Llama(model_path=str(args.model), n_threads=2, n_threads_batch=2,
                    n_ctx=1024, verbose=False, seed=113)
        with path.open("x") as output:
            for row in assignments():
                cue = (f"<|im_start|>system\n{SYSTEM}<|im_end|>\n"
                       f"<|im_start|>user\n{row['setting']}<|im_end|>\n<|im_start|>assistant\n")
                grammar = LlamaGrammar.from_string(r'root ::= [가-힣] [가-힣 0-9,]* [.?]', verbose=False)
                answer = llm.create_completion(prompt=cue, temperature=0.75, seed=row["seed"],
                                               grammar=grammar, max_tokens=80, stop=["<|im_end|>", "\n"])
                row["request"] = " ".join(answer["choices"][0]["text"].split())
                print(json.dumps(row, ensure_ascii=False), file=output, flush=True)
                print(row["id"], flush=True)
    print(path.name, hashlib.sha256(path.read_bytes()).hexdigest())


if __name__ == "__main__":
    main()
