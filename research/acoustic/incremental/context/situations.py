"""A fixed-size replacement set for a new experiment after retiring the first holdout."""

import argparse
import random
from pathlib import Path

from development import ROOT, existing

# isort: split
from common import keys, normal, save, verify
from make_data import VOICES

# Source nouns, common units and alternate ways to ask for the result. No
# evaluation transcript is part of the generation grammar or runtime.
DOMAINS = {
    "시간": (
        "기차 환승|지하철 탑승|버스 운행|여행|식사|작업|검수|일한|전화 통화|준비|연습|책 읽는|수영|등산|공연|촬영|운동|면담|식당 대기|조립|출퇴근|대화|휴식|장비 가동|도서관 이용|이동|시청|충전|집중|낮잠|프로젝트 수행|영업|접수|세탁|방문|자전거 주행|발표|심사|비행|이용|산책|회의|재생|달리기|대여|근무|주차",
        "분|분|분|초|초|시간",
        "이용 시간|소요 시간|시간|시간",
        "오래 걸린 건|긴 시간|오래 쓴 시간|시간이 긴 기록",
        "소요 시간이|시간이",
        "걸렸",
        "긴",
        "짧은",
    ),
    "무게": (
        "과일 바구니|얼음|쌀가마|강아지|새끼 고양이|서류 봉투|짐가방|여행용 배낭|가구|다람쥐|채소 상자|농작물|장작|등산 장비|큰 생선|사과|나무|우편물|캐리어|광석|수확물|벽돌|조각품|책 더미|기계 부품|오렌지|원두|빵 반죽|감자 자루|고기|곡물 포대|의자|중고 책|견본|재활용품|소포|자동차 부품|짐|국제 택배|쌀 포대|컨테이너|건축 자재|운동 기구|돌멩이|낚시 도구|고구마|수박",
        "킬로그램|킬로|킬로|그램|킬로그램|톤",
        "중량|무게|무게|무게",
        "무거운 것|무거운 짐|큰 무게|무게가 나가는 것",
        "무게가|중량이",
        "나갔",
        "무거운",
        "가벼운",
    ),
    "점수": (
        "퀴즈|체력 검사|작문|온라인 게임|양궁|인지 검사|수행 평가|스키 경기|품질 검사|단어 시험|댄스 경연|교내 대회|전반전|체조|면접|사내 경진 대회|실기 시험|발표|봉사 활동|배구|자격 시험|볼링|전략 게임|체육 대회|수학 평가|기말고사|토론|발표 대회|기술 심사|연습 경기|수업 참여|체력장|만족도|시합|필기시험|주말 경기|자기 평가|연주 심사|오디션|심사 위원|국어 시험|정기 평가|모의 시험|농구|게임",
        "점|점|점|점|점|점",
        "득점|점수|점수|점수|평가 점수",
        "점수가 높은 것|높은 점수|많이 받은 점수|높게 나온 점수",
        "점수가|득점이",
        "받았",
        "높은",
        "낮은",
    ),
    "금액": (
        "야시장|후원 행사|식재료 구입|친목 모임|공연 예약|수리 비용|교통비|숙박비|가족 식사|온라인 주문|택시 이용|병원 진료|송금|외식|장보기|공동 구매|전시회|교육비|도서 구매|반품|배송비|간식비|가게 영수증|동호회 회비|해외 직구|마켓|기부|보험료|저축|학교 바자회|여행 경비|식대|기념품 구매|의류 구매|운송비|택배비|판매 대금|행사 티켓|기름값|선물 구매|도매 거래|은행 수수료|전기료|투자|구독료|장학금",
        "원|유로|달러|달러|엔|만원|천 원|파운드",
        "결제액|구매 금액|입금액|판매 금액|금액|금액|금액|지출액|후원금",
        "큰 액수|큰 금액|비싼 건|돈이 많이 든 기록",
        "금액이|한 건에",
        "들었",
        "큰",
        "적은",
    ),
}
NAMES = ("점수", "시간", "무게", "금액")


def choose(r, words):
    return r.choice(words.split("|"))


def objective(noun, post):
    last = ord(noun[-1]) - 0xAC00
    return noun + post[int(0 <= last < 11172 and last % 28 != 0)]


def make(r, target, idx, negative=None):
    f, group, operator, condition, bound = target
    nouns, units, aliases, superlatives, subjects, _verb, more, less = DOMAINS[f]

    def pick(words):
        return choose(r, words)

    unit = pick(units)
    scene = pick(nouns)
    # Keep the canonical noun in most examples, mix in field-specific aliases.
    noun = f if r.random() < 0.68 else pick(aliases)
    obj = objective(noun, "를을")
    topic = objective(noun, "는은")
    high = pick(superlatives)
    n = pick("십|십|십|열") if bound == 10 else pick("이십|이십|이십|스무")
    if unit not in ("시간", "킬로", "킬로그램", "그램", "톤", "달러", "유로", "파운드"):
        n = {"열": "십", "스무": "이십"}.get(n, n)
    value = n + " " + unit
    number = n if idx == 4 and r.random() < 0.33 else value
    prefix = pick(
        "내가|평소에|나|여기서|이제|저기|그러면|앞으로|요새|매번|아까|이번에|방금|여태|참|혹시|일단|있잖아|우리|우선|||"
    )
    team = (
        pick(
            "팀마다|팀별로|팀별로|팀별|팀별로 나눠서|각 팀에서|같은 팀끼리|팀 구분해서|각 팀별로|팀을 나눠|팀에 따라"
        )
        if group
        else pick("전체|전부 모아서|통틀어|모두|다 같이||||||")
    )
    title = {
        "sum": pick("합계|총합|누계|합산 결과|더한 값|다 합친 값|합계|총합계"),
        "mean": pick("평균|평균|평균값|평균치|산술 평균|평균"),
        "high": pick("최댓값|최대치|최대값|최고 기록|최고치|최댓값|최고값"),
    }[operator]
    if f == "점수":
        title = r.choice(
            [title, {"sum": "총점", "mean": "평균 점수", "high": "최고점"}[operator]]
        )
    if f == "금액":
        title = r.choice(
            [
                title,
                title,
                {"sum": "총액", "mean": "평균 금액", "high": "최대 금액"}[operator],
            ]
        )
    ending = pick(
        "보여 줄래|한눈에 보이면 좋겠어|좀 알려 줘|계산해 줘|보여 줘요|알려 주세요|확인하게 해 줘|궁금하거든|볼 수 있어|확인하고 싶어요|알고 싶어|보고 싶어|구해 줄 수 있어|바로 볼래|뽑아 줘|가르쳐 줄래|보고 싶은데"
    )
    ask = {
        "sum": pick(
            f"더해 줘|모두 더하면 얼마야|다 합해 줘|합쳐 볼래|다 더해 주세요|합산해 줄래|전부 합치면 얼마나 돼|총 몇 {unit}인지 궁금해|누적해서 보여 줘|합한 게 총 몇 {unit}인지 알려 줘|다 합쳐서 알려 줘|합계를 내 줘|더해서 보여 줄래"
        ),
        "mean": pick(
            f"평균이 어떻게 될까|평균을 내 주세요|평균 몇 {unit}이지|평균적으로 몇 {unit} 정도야|평균이 얼마인지 궁금해|평균을 계산해 줘|평균이 나오면 좋겠어요|평균값만 보여 줄래|평균을 알고 싶은데"
        ),
        "high": pick(
            f"최댓값이 뭐야|제일 {high}만 알고 싶어|가장 {high}만 뽑아 줘|최고 몇 {unit}이야|최대 몇 {unit}인지 궁금해|제일 {high} 알려 줄래|가장 {high} 보여 줘|최고 기록을 보고 싶어"
        ),
    }[operator]
    if negative is not None:
        rejected = [
            f"{scene} {obj} 합산하고 {value} 이상인 팀만 남겨 줘",
            f"{scene} {objective(title, '를을')} 먼저 구한 다음 그 결과가 {value} 넘을 때만 보여 줘",
            f"{scene} {obj} 입력할게 {value} 이하만 {team} {ask}",
            f"{scene} {noun} 중에 {value} 미만인 기록으로 {team} {title} {ending}",
            f"{value}보다 {less} 것만 남기고 {scene} {noun} {ask}",
            f"{scene} {obj} 적으면 {value} 넘은 항목 개수만 {ending}",
            f"{team} {scene} {noun} 가운데 {value} 이상인 것들로 최솟값을 구해 줘",
            f"{scene} {noun} 중에 {value} 넘긴 것에서 중앙값 {ending}",
            f"{scene} {noun} {value}부터 시작해서 {pick('삼십|사십|오십')} {unit}까지만 {ask}",
            f"{scene} {topic} {pick('다섯|십오|이십오|삼십|열두|팔십|사십|오십|스물세')} {unit} 이상일 때만 {team} {ask}",
            f"{scene} {noun} {value} 넘은 것 중에 두 번째로 {more} 걸 알려 줘",
            f"{scene} {obj} 적을 때마다 {team} 평균이랑 최대를 같이 볼 수 있게 해 줘",
            f"{scene} {noun} {title}만 {pick('학생별로|날짜별로|사람마다|학교마다|학급별로|종류별로|가게별로|과목별로|직원별로|도시마다')} {ending}",
            f"{scene} {noun} {value} 이상이 새로 들어오면 알림 보내 줄래",
            f"{scene} {obj} 쓸 때 {pick('설명이랑|날짜랑|장소랑|사진이랑|담당자랑')} 같이 보관하게 해 줘",
            f"{scene} {noun} 최근 {pick('세|다섯|열|두')} 건만 갖고 {ask}",
            f"{scene} {noun} {value} 넘은 것만 크기순으로 정렬해 줘",
            f"{scene} {noun} {value} 이상이면 두 배로 계산해서 다 더해 줘",
            f"{team} {scene} {noun} {objective(title, '가이')} 가장 큰 팀을 찾고 있어",
            f"{scene} {obj} 기록할 때 {value}보다 작으면 입력을 거부해 줘",
            f"{scene} {noun} {objective(title, '가이')} {objective(value, '를을')} 초과했는지 판단해 줘",
            f"{scene} {noun} 평균이 {value} 이상인 팀별로 표를 만들고 싶어",
            f"{scene} {topic} 딱 {value}일 때만 계산에 넣어서 {ask}",
            f"{scene} {noun} {value} 이상인 팀의 수를 알려 줘",
        ]
        phrase = rejected[negative]
    else:
        action = ask if r.random() < 0.65 else title + " " + ending
        if condition == "none":
            phrase = [
                f"{scene} {obj} 기록할 때 {team} {action}",
                f"{team} {scene} {noun} {title} {ending}",
                f"{scene} {obj} 적어 둘게 {team} {action}",
                f"지금까지 {scene} {noun} {team} {action}",
                f"{team} {scene} {obj} {ask}",
                f"{scene} {topic} {team} {title} 몇 {unit}인지 {ending}"
                if operator != "mean"
                else f"{scene} {noun} {team} 평균이 몇 {unit}인지 {ending}",
                f"{scene} {obj} 하나씩 넣으면 {team} {title} {ending}",
                f"{team} {title} {ending} {scene} {obj} 써 놓을게",
                f"{scene} {topic} 계속 바뀌는데 {team} {action}",
                f"내가 적은 {scene} {noun} 중에서 {team} {action}",
                f"{team} {scene} {noun} 적어 놓은 걸로 {action}",
                f"{scene} {obj} 입력해서 {team} {action}",
            ][idx]
        else:
            pos = condition == "ge"
            criteria = pick(
                f"{number} 이상인 것만|{number} 이상만|{number}부터|{number}도 포함해서 그 이상만|적어도 {number}인 것만|{number} 이상 나온 것만|{number} 이상인 기록만|{number}부터 포함해서|{number} 미만은 빼고|{number} 이상인 경우에만"
                if pos
                else f"{number} 초과인 것만|{number} 넘은 것만|{number} 초과만|{number} 넘긴 것만|{number}보다 {more} 것만|{number} 넘는 경우만|{number} 이하는 빼고|{objective(number, '를을')} 넘기는 것만|{number} 넘어야 포함해서|{number}보다 더 {more} 기록으로"
            )
            cond = (
                pick(
                    f"{number} 이상인|{number}부터 기록한|{number} 이상 나온|{number} 이상인"
                )
                if pos
                else pick(
                    f"{number} 넘은|{number} 초과인|{objective(number, '를을')} 넘긴|{number}보다 {more}"
                )
            )
            phrase = [
                f"{scene} {noun} {criteria} {team} {action}",
                f"{team} {criteria} {scene} {noun} {action}",
                f"{cond} {scene} {noun} {team} {action}",
                f"{team} {scene} {noun} {criteria} {title} {ending}",
                f"{scene} {obj} 적으면 {criteria} {team} {action}",
                f"{team} {scene} {noun} {action} {criteria}",
                f"{scene} {pick(subjects)} {criteria} {team} {ask}",
                f"{scene} {noun} {team} {title} {ending} {criteria}",
                f"{criteria} {team} {scene} {obj} {ask}",
                f"{team} {scene} {obj} 계속 모아서 {criteria} {title} {ending}",
                f"{scene} 기록에서 {criteria} {team} {ask}",
                f"{team} {title} {ending} {scene} {topic} {criteria}",
            ][idx]
    return " ".join((prefix + " " + phrase).split()) + pick(".|?|.|.")


def generate():
    rng = random.Random(240783)
    rows = []
    seen = {normal(r["text"]) for r in existing()}

    def put(k, j, neg=None):
        for _ in range(80):
            phrase = make(rng, k, j, neg)
            if 9 <= len(phrase) <= 57 and normal(phrase) not in seen:
                break
        else:
            raise ValueError("Could not build a new training phrase")
        seen.add(normal(phrase))
        rows.append(
            {
                "id": f"situ{len(rows):04}",
                "split": "negative" if neg is not None else "train",
                "text": phrase,
                "target": list(k) if neg is None else None,
                "seed": 957000 + len(rows),
                "voice": rng.choice(VOICES),
            }
        )

    for j in range(12):
        for k in keys():
            put(k, j)
    for f in NAMES:
        for j in range(24):
            for _ in range(4):
                put(
                    (
                        f,
                        rng.choice([True, False]),
                        rng.choice(["sum", "mean", "high"]),
                        "ge",
                        rng.choice([10, 20]),
                    ),
                    0,
                    j,
                )
    rng.shuffle(rows)
    verify(rows, True)
    verify(existing() + rows)
    return rows


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, default=ROOT / "data" / "situations.jsonl")
    save(generate(), p.parse_args().out)
