"""Local, unprivileged utterance writer. No product imports, ASR or scoring.

Emit the first passing utterance for each immutable brief. The limited filters
below check writing quality only. Keep the best attempt even when none passes.
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

SYSTEM = """Write ONE short voice request from a real person in natural informal Korean.
Choose a specific situation or object. Express the user's problem or desired outcome.
Keep the original intent and ALL details including units, averages, extremes, constraints and repetitions.
Do not supply numbers, prices, specific dates, examples of data, app features, user interface details, calculations, instructions or an answer.
Prefer an ordinary short sentence ending in -싶어, -궁금해, -헷갈려 or -할까?"""
EXAMPLES = [
    ("어딘가에 가야 한다. 대중교통편을 알고 싶다.", "시청 근처 전시회에 가고 싶은데 버스나 지하철로 어떻게 갈까?"),
    ("여러 후보 장소 중에 좌석이 가장 많은 곳이 궁금하다.", "동네 독서실 중에 어디가 자리가 제일 많은지 궁금해."),
    ("어떤 물품을 여러 사람이 같이 쓰는데 언제 고장 났는지 모른다.", "회사 카메라를 여러 명이 쓰니까 언제부터 고장이었는지 모르겠어."),
    ("한 달에 어떤 제품을 평균적으로 몇 개나 사는지 궁금하다.", "고양이 간식을 한 달에 평균 몇 개나 사는지 알고 싶어."),
]

# Contrast checks apply across all strata. They look only at the generic
# instructions given to the writer, not any downstream recognizer vocabulary.
CONTRAST = [
    ("평균", "평균|보통|한번에얼마|한번당|한번에몇"),
    ("할인", "할인|깎|세일"),
    ("인상", "오르|올라|인상|비싸"),
    ("배송비", "배송|배달|택배|운송|우송"),
    ("직전", "이전|직전|어제|지난|마지막|그전|저번|전보다|전날|전회"),
    ("기한|마감|반납일|유효기간", "날짜|기한|날이|기간|마감|상해|썩|먼저|반납일|납부일|유통|만료"),
    ("중복|두번하는|겹치", "두번|두명|겹|이미|또|중복|다시|같은|동시에|한번만|이중"),
    ("예산", "예산|한도|쓸돈|가진돈|있는돈|정해진돈"),
    ("표를|투표", "표|다수결|지지|여럿이선택|의견이많"),
    ("무작위|제비뽑기", "제비|랜덤|추첨|무작위|뽑기"),
    ("날짜별|일자별|날짜와|어느날", "날|날짜|일자|일별|매일|언제|일기|하루|일정|어느때"),
    ("점수|평점", "점|성적|평가|등급"),
    ("똑같이|정산", "똑같|같이|동일|나누|나눠|정산|공평|반반|각자|한사람|인당|사람당"),
    ("달을저축|매달", "달|개월|저축|매월"),
    ("시속", "시속|속도|시간당"),
    ("최소기준", "기준|부족|적게|최소|모자|이하|미만"),
]


def check(text, brief):
    compact = text.replace(" ", "")
    goal = brief.replace(" ", "")
    bad = []
    if not 15 <= len(text) <= 73 or text[-1:] not in (".", "?"):
        bad.append("length")
    if re.search(r"정렬|입력|메뉴|버튼|앱을|기능을|수식을|알림|문자를|목록으로|애플리케이션|프로그램|보여주는앱", compact):
        bad.append("interface")
    if re.search(r"(천|만|백|십|오|삼|사|육|팔|구)원|[열세네다섯여섯]개(?:씩|를|에|만)|[칠팔육오삼사]시[에부까]|[삼사오칠팔육]개월", compact):
        bad.append("literal")
    if re.search(r"(.{3,})\1|([가-힣])\2{2,}|하자[.?]$|할게[.?]$|하는거다[.?]$|하면된다[.?]$", compact):
        bad.append("style")
    if compact == goal:
        bad.append("copy")
    for mention, expect in CONTRAST:
        if re.search(mention, goal) and not re.search(expect, compact):
            bad.append(mention)
    return bad


def author(model, threads):
    from llama_cpp import Llama, LlamaGrammar
    llm = Llama(model_path=str(model), n_threads=threads, n_threads_batch=threads,
                n_ctx=1536, verbose=False, seed=113)
    prefix = f"<|im_start|>system\n{SYSTEM}<|im_end|>\n"
    for example, response in EXAMPLES:
        prefix += (f"<|im_start|>user\n{example}<|im_end|>\n"
                   f"<|im_start|>assistant\n{response}<|im_end|>\n")

    def write(brief, seed, attempt):
        cue = prefix + f"<|im_start|>user\n{brief}<|im_end|>\n<|im_start|>assistant\n"
        grammar = LlamaGrammar.from_string(r'root ::= [가-힣] [가-힣 ,]* [.?]', verbose=False)
        result = llm.create_completion(
            prompt=cue, temperature=(0.62, 0.46, 0.78, 0.32)[attempt],
            seed=(seed + attempt * 7919) % (2**31), grammar=grammar,
            max_tokens=80, stop=["<|im_end|>", "\n"])
        return " ".join(result["choices"][0]["text"].split())
    return write


def select(brief, attempts):
    def penalty(i):
        bad = check(attempts[i], brief)
        return (any(r in bad for r in ("length", "copy", "interface")), len(bad), i)
    return min(range(len(attempts)), key=penalty)


def read_lines(path):
    return [json.loads(line) for line in path.read_text().splitlines()]


def validate(row, attempts):
    assert 1 <= len(attempts) <= 4
    assert not any(not check(s, row["meaning"]) for s in attempts[:-1])
    n = select(row["meaning"], attempts)
    if len(attempts) < 4:
        assert not check(attempts[n], row["meaning"])
    request = attempts[n]
    assert request and re.fullmatch(r"[가-힣 ,.?\s]+", request)
    return {**row, "request": request}


def run(folder, name, write):
    cases = read_lines(folder / (name + ".briefs"))
    trail = folder / (name + ".attempts")
    log = read_lines(trail) if trail.exists() else []
    assert len(log) <= len(cases) == 40
    prompts = []
    for i, row in enumerate(cases):
        if i == len(log):
            attempts = []
            for j in range(4):
                text = write(row["meaning"], row["writing"], j)
                attempts.append(text)
                if not check(text, row["meaning"]):
                    break
            log.append(attempts)
            with trail.open("a") as fd:
                fd.write(json.dumps(attempts, ensure_ascii=False) + "\n")
        prompts.append(validate(row, log[i]))
        print(name, i + 1, "of", len(cases), file=sys.stderr, flush=True)
    out = folder / (name + ".jsonl")
    content = "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in prompts)
    if out.exists():
        assert out.read_text() == content
    else:
        with out.open("x") as fd:
            fd.write(content)
    for file in (trail, out):
        print(file.name, hashlib.sha256(file.read_bytes()).hexdigest(), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--threads", type=int, default=3)
    parser.add_argument("--dir", type=Path, required=True)
    args = parser.parse_args()
    produce = author(args.model, args.threads)
    for kind in ("first", "second"):
        run(args.dir, kind, produce)
