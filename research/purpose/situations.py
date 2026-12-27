"""First questions from settings. This module sees no app or evaluation logic."""
import argparse
from hashlib import sha256, file_digest
import json
from pathlib import Path
import random

PLACES = (
    "양봉장", "작은 합창단", "필름 현상소", "동네 수선집",
    "고양이 보호소", "가죽 공방", "소형 요트 대여소", "야간 천체 관측 모임",
    "마을 방앗간", "오케스트라 연습실", "커피 로스팅 작업실", "옥상 정원",
    "헌책 장터", "독립 영화제", "철새 관찰 모임", "시골 게스트하우스",
)

SYSTEM = """당신은 다음 장소에서 평소 하는 일이 있는 사람입니다. 직접 보고 적어 둘 수 있는 수치나 관찰 결과를 토대로 알아내고 싶은 것이 있습니다.
그곳에서 실제로 궁금할 만한 구체적인 질문 하나를 한국어 반말 한 문장으로 말하세요. 정답은 상황에 따라 달라져야 합니다. 이미 갖고 있는 정보만으로 답할 수 있어야 합니다.
원하는 결과만 질문하세요. 숫자 예시, 계산 과정, 해결 방법, 프로그램, 버튼, 화면은 이야기하지 마세요. 외부 지식이나 인터넷이 필요한 질문은 피하세요."""
RULE = 'root ::= [가-힣] [가-힣 0-9,]* "?"'
NAME = "Qwen3.5-2B-Q4_K_M.gguf"


def assignments():
    rng = random.Random(79104019)
    voices = ["F3", "M3", "F5", "M5"] * 4
    rng.shuffle(voices)
    for i, place in enumerate(PLACES):
        yield dict(id=f"u{i+1:02}", setting=place, speaker=voices[i],
                   writing=rng.getrandbits(31), seed=rng.getrandbits(31))


def render(row, choice):
    # Keep truncated, malformed and out-of-scope questions.
    return dict(row, group="unframed", task=row["id"],
                request=" ".join(choice["text"].split()))


def header(model):
    with model.open("rb") as f:
        digest = file_digest(f, "sha256").hexdigest()
    return dict(model=NAME, sha256=digest, system=sha256(SYSTEM.encode()).hexdigest(),
                grammar=sha256(RULE.encode()).hexdigest(), threads=2, limit=72,
                temperature=0.7)


def lines(path):
    return [json.loads(s) for s in path.read_text().splitlines()]


def encode(row):
    return json.dumps(row, ensure_ascii=False) + "\n"


def write(directory, model):
    from llama_cpp import Llama, LlamaGrammar
    assert model.name == NAME
    attempts = directory / "situations.attempts"
    meta = header(model)
    if not attempts.exists():
        attempts.write_text(encode(meta))
    saved = lines(attempts)
    assert saved and saved[0] == meta and attempts.read_bytes().endswith(b"\n")
    pending = list(assignments())
    assert [a["assignment"] for a in saved[1:]] == pending[:len(saved)-1]
    if len(saved) <= len(pending):
        llm = Llama(model_path=str(model), n_threads=2, n_threads_batch=2,
                    n_ctx=1024, seed=33, verbose=False)
        with attempts.open("a") as f:
            for row in pending[len(saved)-1:]:
                prompt = ("<|im_start|>system\n" + SYSTEM + "<|im_end|>\n<|im_start|>user\n"
                          + row["setting"] + "<|im_end|>\n<|im_start|>assistant\n"
                          + "<think>\n\n</think>\n\n")
                grammar = LlamaGrammar.from_string(RULE, verbose=False)
                result = llm.create_completion(prompt=prompt, temperature=meta["temperature"],
                                               seed=row["writing"], grammar=grammar,
                                               max_tokens=meta["limit"], stop=["<|im_end|>", "\n"])
                choice = result["choices"][0]
                f.write(encode(dict(assignment=row, choice=choice, usage=result["usage"])))
                f.flush()
                print(row["id"], flush=True)
    with (directory / "situations.jsonl").open("x") as out:
        for item in lines(attempts)[1:]:
            out.write(encode(render(item["assignment"], item["choice"])))


def check(directory):
    attempts = directory / "situations.attempts"
    corpus = directory / "situations.jsonl"
    meta, *raw = lines(attempts)
    assert meta["model"] == NAME
    assert meta["system"] == sha256(SYSTEM.encode()).hexdigest()
    assert meta["grammar"] == sha256(RULE.encode()).hexdigest()
    assert [item["assignment"] for item in raw] == list(assignments())
    assert [render(a["assignment"], a["choice"]) for a in raw] == lines(corpus)
    for path in (attempts, corpus):
        print(path.name, sha256(path.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dir", type=Path, default=Path(__file__).resolve().parent / "corpus")
    parser.add_argument("--model", type=Path)
    args = parser.parse_args()
    if args.model:
        write(args.dir, args.model)
    check(args.dir)
