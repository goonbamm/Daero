"""Six extra expressions per fitted tuple. Replace the remaining growth examples."""

import argparse
import random
from pathlib import Path

from development import ROOT, existing
from situations import DOMAINS, choose, objective

# isort: split
from common import keys, normal, read, save, verify
from make_data import VOICES

# Use an explicit unit. The canonical Daero field name is deliberately absent.
LEXICON = {
    "점수": (
        "점",
        "성적|결과|기록|득점|채점 결과",
        "높은|높게 나온",
        "받은|얻은|따낸",
        "총점",
        "최고점",
    ),
    "시간": (
        "분|초|분",
        "기록|측정 결과|운영 기록|기록",
        "긴|길었던",
        "걸린|걸렸던|쓴",
        "합계",
        "최장 기록",
    ),
    "금액": (
        "달러|원|유로|엔|달러|만 원|달러",
        "지출|영수증|결제 내역|비용|결제액|주문 내역",
        "큰|비싼",
        "결제한|지불한|쓴|들어간",
        "총액",
        "최고액",
    ),
    "무게": (
        "킬로|킬로그램|킬로|그램|킬로그램",
        "측정값|계량 결과|기록|중량",
        "무거운|무겁게 나온",
        "나간|나가는",
        "총중량",
        "최대 중량",
    ),
}


def wording(rng, k, index):
    field, group, op, test, bound = k

    def pick(xs):
        return choose(rng, xs)

    units, nouns, high, how, total, highest = LEXICON[field]
    unit = pick(units)
    subject = pick(DOMAINS[field][0])
    noun = pick(nouns)
    verb = pick(how)
    adjective = pick(high)
    team = (
        pick("팀별로|팀마다|각 팀에서|팀별|팀으로 나눠서|팀끼리|팀을 나눠서|각 팀별로")
        if group
        else pick("전체|전부|다 같이|모두|통틀어||||||")
    )
    value = ("십" if bound == 10 else "이십") + " " + unit
    more = "많이 쓴" if field == "금액" else adjective
    condition = (
        pick(f"{value} 이상인|{value} 이상 {verb}|적어도 {value}인|{value} 이상 나온")
        if test == "ge"
        else pick(
            f"{value} 넘은|{value} 넘는|{value} 초과인|{value}보다 {more}|{objective(value, '를을')} 넘긴"
        )
    )
    requirement = (
        pick(
            f"{value} 이상만|{value} 이상인 건만|{value}부터 포함해서|{value} 미만은 빼고|{value}부터 다 넣고"
        )
        if test == "ge"
        else pick(
            f"{value} 초과만|{value} 넘은 것만|{value} 넘긴 경우만|{value} 이하는 빼고|{value}보다 {more} 것만"
        )
    )
    result = {
        "sum": pick(f"합계|총합|{total}|전부 합친 값|다 더한 결과|합산 결과|합한 값"),
        "mean": pick("평균|평균|평균값|평균치"),
        "high": pick(f"최고 기록|최댓값|최대치|{highest}|가장 {adjective} 값"),
    }[op]
    query = pick(
        "궁금해|알려 줘|보여 줘|알고 싶어|뽑아 줄래|한눈에 보고 싶어|바로 구해 줘|좀 보여 주세요|볼 수 있을까|보고 싶은데"
    )
    action = {
        "sum": pick(
            f"모두 더하면 몇 {unit}이지|다 합쳐서 몇 {unit}인지 {query}|총 몇 {unit} 나와|전부 합하면 얼마나 돼|합계가 몇 {unit}인지 {query}|총합을 구해 줘"
        ),
        "mean": pick(
            f"평균이 몇 {unit}인지 {query}|평균을 내면 몇 {unit} 정도야|평균 몇 {unit}일까|평균이 어떻게 돼|평균을 내 줘|평균값 {query}"
        ),
        "high": pick(
            f"가장 {adjective} 건 몇 {unit}이지|최고 몇 {unit}인지 {query}|최대 몇 {unit} 나왔어|최댓값 {query}|제일 {adjective} 게 몇 {unit}인지 {query}"
        ),
    }[op]
    first = pick(
        "실은|혹시|저번에|지금까지|이번에|여기서|그럼|이거|내|우리|저기|여태|잠깐|일단|내가 적은|||||||"
    )
    if test == "none":
        phrase = pick(
            f"{subject} {noun} {team} {result} 몇 {unit}인지 {query}|{team} {subject} 기록에서 {result} 몇 {unit}이나 돼~{subject} {noun} {team} {action}~{team} {subject} {action}~{subject} 한 번씩 적을 때 {team} {result} 몇 {unit}인지 {query}~{subject} {team} {result} 몇 {unit} 나올까".replace(
                "~", "|"
            )
        )
    else:
        phrase = [
            f"{team} {subject} 중 {condition} 것만 {action}",
            f"{condition} {subject} {team} {result} {query}",
            f"{subject} {noun}에서 {requirement} {team} {action}",
            f"{team} {subject} {noun} {result} {query} {requirement}",
            f"{subject} {noun} {team} {requirement} {action}",
            f"{team} {condition} {subject} {noun}만 골라서 {action}",
        ][index]
    return " ".join((first + " " + phrase).split()) + pick(".|?|.|.")


def generate():
    gen = random.Random(944650)
    new = []
    prior = existing() + read(ROOT / "data/situations.jsonl")
    seen = {normal(r["text"]) for r in prior}
    for j in range(6):
        for k in keys():
            for _ in range(90):
                t = wording(gen, k, j)
                if (
                    10 <= len(t) <= 55
                    and k[0] not in t
                    and normal(t) not in seen
                    and any(u in t for u in LEXICON[k[0]][0].split("|"))
                ):
                    break
            else:
                raise ValueError(k)
            seen.add(normal(t))
            new.append(
                {
                    "id": f"implicit{len(new):04}",
                    "voice": gen.choice(VOICES),
                    "seed": 970000 + len(new),
                    "split": "train",
                    "text": t,
                    "target": list(k),
                }
            )
    gen.shuffle(new)
    verify(new, True)
    verify(prior + new)
    return new


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, default=ROOT / "data/implicit.jsonl")
    save(generate(), p.parse_args().out)
