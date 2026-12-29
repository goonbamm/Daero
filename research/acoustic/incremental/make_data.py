"""Controlled paraphrases and negative neighbours. Independent prompt files stay separate."""

import argparse
import random

from common import DATA, keys, normal, old_prompts, read, save, verify

VOICES = ("F1", "F2", "F3", "M1", "M2", "M3")
VALUES = {10: ["십", "십", "십", "열"], 20: ["이십", "이십", "이십", "스물"]}
OBJECTS = {"점수": "점수를", "시간": "시간을", "금액": "금액을", "무게": "무게를"}
NOUNS = {
    "sum": [
        "합계",
        "총합",
        "합",
        "총합계",
        "더한 값",
        "전부 더한 결과",
        "다 합한 값",
        "합산한 값",
        "합친 값",
        "누계",
        "총액",
    ],
    "mean": ["평균", "평균", "평균값", "평균치", "산술 평균", "평균 값", "평균 수치"],
    "high": [
        "최댓값",
        "최대값",
        "최대",
        "가장 큰 값",
        "제일 큰 값",
        "가장 높은 값",
        "제일 높은 값",
        "최고치",
        "최고 기록",
        "가장 큰 수",
    ],
}
ACTIONS = {
    "sum": [
        "모두 더해 줘",
        "합산해 줘",
        "다 더하면 얼마야",
        "전부 합치면 얼마야",
        "합계를 내 줘",
        "합쳐 줘",
        "총합을 구해 줘",
        "누적해서 보여 줘",
        "다 합해 줘",
        "더해 줄래",
        "총 얼마인지 궁금해",
        "한데 모아 더해 봐",
        "합이 얼마인지 알고 싶어",
        "전부 합한 결과가 궁금해",
        "누적 합계를 보고 싶어",
    ],
    "mean": [
        "평균을 내 줘",
        "평균 내 볼래",
        "평균이 궁금해",
        "평균을 구해 줘",
        "평균 좀 알려 줘",
        "평균값을 보여 줘",
        "평균은 얼마야",
        "평균적으로 얼마인지 알고 싶어",
        "평균값이 얼마인지 보고 싶어",
        "평균치가 어떻게 돼",
        "평균을 계산해 줘",
    ],
    "high": [
        "제일 큰 걸 골라 줘",
        "가장 큰 걸 보여 줘",
        "최고치를 뽑아 줘",
        "최대가 얼마인지 알려 줘",
        "최댓값을 구해 줘",
        "제일 높은 값이 얼마야",
        "최대값이 궁금해",
        "가장 높은 걸 하나만 보여 줘",
        "제일 큰 값만 뽑아 줄래",
        "가장 큰 숫자를 찾아 줘",
        "최고 기록을 보고 싶어",
        "어느 게 가장 커",
    ],
}
EXTREME = {
    "점수": ("높", "최고 점수", "점수가 가장 높았을 때 얼마야", "제일 높은 점수"),
    "시간": ("길", "최장 시간", "제일 오래 걸린 게 얼마야", "가장 오래 걸린 시간"),
    "무게": ("무겁", "최대 무게", "제일 무거운 게 얼마야", "가장 무거운 무게"),
    "금액": ("많", "최대 금액", "가장 큰 금액이 얼마야", "제일 큰 금액"),
}
REL = {
    "점수": ("높은", "높아야 해"),
    "시간": ("긴", "길어야 해"),
    "금액": ("많은", "많아야 해"),
    "무게": ("무거운", "무거워야 해"),
}
TEAMS = [
    "팀별로",
    "팀마다",
    "각 팀별로",
    "한 팀씩 따로",
    "각 팀에서",
    "팀 단위로",
    "팀별로 각각",
    "팀으로 나눠서",
    "팀별로 따로따로",
    "팀을 나눠서",
    "팀별로",
    "팀마다 따로",
]
START = [
    "",
    "",
    "",
    "있잖아",
    "앞으로",
    "내가",
    "일단",
    "여기서",
    "이번에",
    "그동안",
    "지금까지",
    "저기",
    "나중에",
    "이거",
    "매번",
]


def norm(s):
    return (
        " ".join(s.strip().split())
        .replace(" ,", ",")
        .replace(" .", ".")
        .replace(". .", ".")
        .replace("..", ".")
        .replace("?,", "?")
    )


def positive(k, style, r):
    f, g, o, c, v = k
    pick = r.choice
    obj = OBJECTS[f]
    tag = f + ("가" if f in ("무게", "점수") else "이")
    term = pick(NOUNS[o][:-1] if f != "금액" and o == "sum" else NOUNS[o])
    action = pick(ACTIONS[o])
    extreme = EXTREME[f]
    if o == "high" and r.random() < 0.42:
        action = extreme[2]
    n = pick(VALUES[v]) if v else ""
    qualifier = {
        "none": [""],
        "ge": [
            f"{n} 이상인",
            f"{n}보다 크거나 같은",
            f"{n} 이상 되는",
            f"적어도 {n}은 되는",
            f"{n}과 같거나 큰",
            f"{n}부터 시작하는",
            f"{n}보다 작지 않은",
            f"{n} 이상인",
        ],
        "gt": [
            f"{n}을 넘는",
            f"{n} 초과인",
            f"{n}보다 {REL[f][0]}",
            f"{n}보다 큰",
            f"{n} 넘은",
            f"{n}을 초과하는",
            f"{n} 넘게 나온",
            f"{n}보다 더 큰",
            f"{n}을 넘긴",
        ],
    }[c]
    qualifying = pick(qualifier)
    clause = pick(
        {
            "none": [
                "",
                "",
                "",
                "하나도 빠짐없이",
                "전부",
                "기록한 거 다",
                "전체 기록으로",
                "빠짐없이",
            ],
            "ge": [
                f"{n} 이상만",
                f"{n}부터 포함해서",
                f"{n} 미만은 빼고",
                f"{n}보다 작은 건 제외하고",
                f"{n} 이상만 추려서",
                f"{n}부터",
                f"{n}보다 낮은 건 빼고",
                f"{n} 이상인 것만 모아서",
                f"{n}도 넣고 그 위로만",
                f"최소 {n}인 것부터",
            ],
            "gt": [
                f"{n} 초과만",
                f"{n}이 넘는 것만",
                f"{n} 이하는 빼고",
                f"{n} 이하인 건 제외하고",
                f"{n}보다 큰 것만",
                f"{n}을 넘긴 것끼리만",
                f"{n} 넘는 것들만 골라서",
                f"{n} 초과한 것만",
                f"{n}은 빼고 그 위로만",
                f"{n} 초과인 값만",
            ],
        }[c]
    )
    if v and r.random() < 0.36:
        clause = qualifying + pick(
            [" 것만", " 값들만 골라", " 기록만 골라서", " 애들만 모아", " 항목만 넣고"]
        )
    end = pick(
        {
            "none": [
                "모든 기록으로",
                "전부 포함해서",
                "하나도 빼지 말고",
                "매번 저장할 때마다",
                "전체를 기준으로",
            ],
            "ge": [
                f"{n} 이상인 것만 넣어 줘",
                f"{n}부터 포함해 줘",
                f"{n} 미만은 빼 줘",
                f"{n}보다 작은 건 빼고",
                f"{n} 이상인 경우만 쳐 줘",
                f"{n}과 같은 것도 포함해서 그 이상만",
                f"{n} 이상만 계산해",
            ],
            "gt": [
                f"{n}보다 큰 것만 넣어 줘",
                f"{n} 이하는 빼 줘",
                f"{n}을 넘은 값만 쓸 거야",
                f"단 {n} 초과인 것만",
                f"{n}보다 {REL[f][1]}",
                f"{n}은 넘겨야 돼",
                f"{n} 초과만 계산해",
            ],
        }[c]
    )
    scope = pick(TEAMS) if g else pick(["", "", "", "", "", "전체", "통틀어"])
    team = (
        pick(["팀별", "각 팀의", "우리 팀별", "팀마다", "팀별"])
        if g
        else pick(["", "", "전체", "전체의"])
    )
    group = pick(["팀별로", "팀마다", "각 팀별로", "팀별로 각각"]) if g else ""
    request = pick(
        [
            "알려 줘",
            "구해 줘",
            "알고 싶어",
            "보여 주면 좋겠어",
            "알려 줄래",
            "보고 싶어",
            "구하고 싶어",
            "좀 보여 줘",
            "계산해 줘",
            "어떻게 돼",
            "부탁해",
        ]
    )
    start = pick(START)
    record = pick(
        [
            "적을 때마다",
            "기록하면",
            "넣으면",
            "입력하면",
            "한 번씩 적을게.",
            "모아서",
            "저장해 두고",
            "적어 놓을 테니까",
            "계속 기록할 거야.",
            "기록해 뒀어.",
            "입력할 테니",
        ]
    )
    past = pick(
        [
            "적어 둔",
            "모아 둔",
            "내가 입력한",
            "기록된",
            "입력하는",
            "여태 적은",
            "저장한",
            "지금까지 쌓인",
            "여기 적힌",
        ]
    )
    metric = f + (" 합계" if o == "sum" else " 평균" if o == "mean" else " 최댓값")
    natural = {
        "sum": pick(["총" + f, "누적 " + f, f + " 합계", f + " 총합", "다 더한 " + f]),
        "mean": "평균 " + f,
        "high": pick([extreme[1], extreme[3], "가장 큰 " + f]),
    }[o]
    cond = qualifying + " 기록만 따져서" if v else ""
    select = qualifying + " 값만" if v else "값들을"
    phrase = [
        f"{start} {scope} {obj} {record} {clause} {action}",
        f"{start} {past} {f} 중에서 {clause} {scope} {action}",
        f"{start} {tag} {qualifying} 경우 {scope} {term} {request}"
        if v
        else f"{past} {obj} {scope} {action}",
        f"{scope} {qualifying} {f} 기록의 {term} {request}",
        f"{start} {clause} {team} {natural} {request}",
        f"{scope} {f} 기록할래. {clause} {action}",
        f"{start} {team} {natural} {request}. {end}",
        f"{clause} {scope} {obj} {action}",
        f"{past} {obj} {scope} {action}. {end}",
        f"{start} {f} 말이야. {scope} {clause} {action}",
        f"{qualifying} {f} 기록만 가지고 {group} {term} {request}",
        f"{start} {obj} {record} {scope} {clause} {term} {request}",
        f"{scope} {f} 중 {select} 써서 {term} {request}",
        f"{start} {f} 기록이 있어. {clause} {team} {term} {request}",
        f"{scope} {metric} {request}. {end}",
        f"{f} 입력할 때 {clause} {scope} {action}",
        f"{start} {scope} {f} 기록에서 {cond} {action}",
        f"{start} {obj} {group} 나중에 {action}. {end}",
        f"{team} {f} 중에 {clause} {action}",
        f"{term} {request}. {scope} {qualifying} {f} 기록으로",
        f"{start} {group} {obj} 쓸 건데 {clause} {term} {request}",
        f"{scope} {clause} {natural} {request}",
    ]
    return norm(phrase[style] + pick([".", "?"]))


def words():
    return {normal(r["text"]) for r in old_prompts()}


def generated():
    r = random.Random(10180)
    seen = words()
    rows = []
    for i in range(22):
        batch = keys()
        r.shuffle(batch)
        for k in batch:
            for _ in range(100):
                text = positive(k, i, r)
                if normal(text) not in seen:
                    break
            else:
                raise ValueError(k)
            seen.add(normal(text))
            rows.append(
                {
                    "id": f"grow{len(rows):04}",
                    "split": "train",
                    "voice": r.choice(VOICES),
                    "seed": 841000 + len(rows),
                    "text": text,
                    "target": list(k),
                }
            )
    return rows


def negative(f, case, r):
    """Contrasts differ in operator, field, number, extra action or predicate scope."""
    pick = r.choice
    x = OBJECTS[f]
    y = f + ("가" if f in ("점수", "무게") else "이")
    t = pick(["십", "이십", "열", "스물"])
    b = pick(
        [
            "다섯",
            "삼십",
            "오십",
            "백",
            "십오",
            "이십오",
            "오",
            "사십",
            "이",
            "삼",
            "천",
            "서른",
            "다섯",
            "일곱",
            "십일",
        ]
    )
    condition = pick([t + " 이상", t + "보다 큰 것", t + " 초과", "", t + "을 넘는 것"])
    prefix = pick(["", "기록한", "여태", "적어 둔", "내가 쓴", "지금까지", "여기", ""])
    group = pick(["팀별로", "팀마다", "각 팀에서", "", "", ""])
    alt = pick(
        [
            "매출",
            "지출",
            "수입",
            "개수",
            "온도",
            "키",
            "속도",
            "길이",
            "기온",
            "거리",
            "수량",
            "평점",
            "비용",
            "횟수",
            "크기",
            "넓이",
            "가격",
        ]
    )
    period = pick(
        [
            "이번 달",
            "매주",
            "오늘",
            "어제",
            "내일",
            "이번 주",
            "지난달",
            "지난주",
            "오전에",
            "주말에",
            "월요일에",
        ]
    )
    op = pick(["평균", "합계", "최댓값", "최대", "총합"])
    action = pick(
        [
            "합계를 구해 줘",
            "평균 좀 내 줘",
            "최댓값을 알고 싶어",
            "다 더해 줘",
            "제일 큰 값이 궁금해",
            "모두 합쳐 줘",
            "평균을 알려 줘",
            "합산해 줘",
        ]
    )
    dis = pick(
        [
            "최소",
            "최솟값",
            "최소값",
            "중간값",
            "중앙값",
            "건수",
            "표준 편차",
            "비율",
            "개수",
            "최빈값",
            "최저 기록",
            "두 번째로 큰 값",
        ]
    )
    until = pick(
        [
            f"{t} 미만",
            f"{t} 이하",
            f"{t}보다 작은 것",
            f"{t}보다 낮은 것",
            f"{t} 안 되는 것",
            f"{t}보다 적은 것",
            f"{t}이 안 되는 것",
            f"{t}을 넘지 않는 것",
            f"딱 {t}인 것",
            f"{t}을 뺀 나머지",
        ]
    )
    forms = [
        f"{group} {x} {until}만 {action}",
        f"{until}만 골라서 {group} {f} {op} 알려 줘",
        f"{group} {f} {op} 내 줘. {until}만 포함해 줘",
        f"{group} {f} 중에 {b} 이상만 {action}",
        f"{b} 넘은 {f}만 따로 {group} {action}",
        f"{group} {f} {op} 좀 보여 줘. {b} 초과인 것만",
        f"{group} {f} 기록에서 {condition}만 골라 {dis} 알려 줘"
        if condition
        else f"{group} {f} 기록의 {dis}을 구해 줘",
        f"{group} {f} 중 {pick(['제일 작은 것', '가장 작은 값', '최저치', '최소인 것', '제일 낮은 것', '가장 적은 값'])} 알려 줘",
        f"{group} {f} {dis}이 궁금해",
        f"{group} {x} 기록하고 {condition}인 게 몇 개인지 세 줘"
        if condition
        else f"{group} {x} 몇 번 입력했는지 알려 줘",
        f"{group} {alt} 중에서 {t} 이상만 {action}",
        f"{group} {alt} {op} 보여 줘",
        f"{group} {alt} 적을 때마다 {action}",
        f"{period} 기록한 {f}만 {group} {action}",
        f"{group} {f} {op} 내 줘. {period} 쓴 것만",
        f"{pick(['최근', '마지막', '처음'])} {pick(['두', '세', '다섯', '열'])} 번의 {f}만 {group} {action}",
        f"{group} {x} 기록하면 {t} 넘는 순간 {pick(['알려 줘', '소리를 내 줘', '빨갛게 해 줘', '메시지를 보내 줘', '멈춰 줘'])}",
        f"{group} {f} {op} {pick(['친구한테 보내 줘', '엑셀로 뽑아 줘', '그래프로 그려 줘', '순서대로 정렬해 줘', '큰 순으로 보여 줘', '날짜별로 나눠 줘', '문자로 보내 줘'])}",
        f"팀별 {f} {op}가 {t} 이상인 팀만 보여 줄래",
        f"팀마다 {f} {op}부터 구하고 {t} 초과한 팀만 찾고 싶어",
        f"팀별로 {x} 다 더한 다음에 {pick(['순위를 매겨 줘', '평균을 내 줘', '제일 높은 팀을 골라 줘', '합계가 큰 순서로 보여 줘', '십을 넘는 팀만 보여 줘', '합계가 이십 이상이면 표시해 줘'])}",
        f"팀별 {f} {op} 중에 가장 큰 값이 궁금해",
        f"{group} {x} {t}씩 {pick(['더해서', '곱해서', '빼서', '나눠서'])} {action}",
        f"{group} {f} {op}랑 {pick(['최솟값', '개수', '중앙값', '순위'])} 같이 알려 줘",
        f"{group} {y} {t} 넘으면 {pick(['표시만 해 줘', '확인받고 기록해 줘', '소리로 읽어 줘', '두 배로 쳐 줘', '따로 저장해 줘', '입력을 막아 줘'])}",
        f"{group} {pick(['같은', '가장 최근', '마지막', '첫 번째'])} {f} 기록을 {pick(['지우고 싶어', '삭제해 줘', '확인해 줘', '보고 싶어', '고치고 싶어'])}",
        f"{group} {x} {pick(['기록해 줘', '입력할게', '저장해 줄래', '적을 거야', '기록하면', '지금 확인해 줘'])}",
        f"{pick(['회사별로', '사람마다', '날짜별로', '부서마다', '이름별로', '종류별로', '개인별로', '지역별로', '월별로', '요일별로'])} {x} {action}",
        f"{group} {x} 적고 {pick(['날짜', '이름', '사진', '메모'])}도 같이 넣어서 {action}",
        f"{group} {x} {pick(['십부터 이십까지만', '이십 이상은 빼고', '십 초과는 빼고', '평균보다 큰 것만', '최고점을 제외하고', '홀수만', '영 이상만', '같은 값은 한 번만'])} {action}",
    ]
    return norm(f"{prefix} {forms[case]}" + pick([".", "?"]))


def contrast():
    r = random.Random(56544)
    seen = words() | {normal(x["text"]) for x in generated()}
    hand = read(DATA / "spoken.jsonl") + [
        {"text": s, "target": None}
        for s in (DATA / "reject.txt").read_text().splitlines()
        if s
    ]
    out = []

    def add(text, k):
        assert normal(text) not in seen
        seen.add(normal(text))
        out.append(
            {
                "id": f"pair{len(out):04}",
                "split": "train" if k else "negative",
                "voice": r.choice(VOICES),
                "seed": 862000 + len(out),
                "text": text,
                "target": k,
            }
        )

    for row in hand:
        add(row["text"], row["target"])
    for i in range(7):
        order = [(f, j) for f in OBJECTS for j in range(30)]
        r.shuffle(order)
        for f, j in order:
            for _ in range(150):
                text = negative(f, j, r)
                if normal(text) not in seen:
                    break
            add(text, None)
    return out


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--out", type=type(DATA), default=DATA)
    opt = args.parse_args()
    gen = generated()
    neg = contrast()
    verify(gen + neg, True)
    verify(gen + neg + old_prompts() + read(DATA / "dev.jsonl"))
    opt.out.mkdir(parents=True, exist_ok=True)
    save(gen, opt.out / "grow.jsonl")
    save(neg, opt.out / "contrast.jsonl")
