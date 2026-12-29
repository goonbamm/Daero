"""Pronunciation, corrections, and late-clause training. Keep 24 combinations out."""

import argparse
import random
from pathlib import Path

from common import DATA, keys, normal, old_prompts, read, save, verify
from make_data import OBJECTS, REL, VOICES, norm


def expansion():
    r = random.Random(84999)
    pick = r.choice
    seen = {
        normal(row["text"])
        for file in ("contrast", "grow")
        for row in read(DATA / (file + ".jsonl"))
    }
    seen.update(normal(x["text"]) for x in old_prompts())

    def positive(k, j):
        f, g, o, c, v = k
        obj = OBJECTS[f]
        subject = f + ("가" if f in ("무게", "점수") else "이")
        n = pick(["십", "십", "열"] if v == 10 else ["이십", "이십", "스물"])
        other = "이십" if v == 10 else "십"
        team = (
            pick(
                [
                    "팀별",
                    "각 팀의",
                    "팀마다",
                    "팀별로",
                    "같은 팀끼리",
                    "한 팀씩",
                    "각 팀별로",
                    "팀 단위로",
                    "팀끼리 따로",
                    "팀마다 따로",
                ]
            )
            if g
            else pick(["", "", "", "다 같이", "모두 통틀어", "전체"])
        )
        adv = (
            pick(["팀별로", "팀마다", "각 팀 안에서", "팀을 나눠서", "팀 단위로"])
            if g
            else ""
        )
        high = pick(
            {
                "무게": ["제일 무거운 것", "가장 무거웠던 값"],
                "시간": ["제일 오래 걸렸던 것", "가장 긴 것"],
                "점수": ["제일 높았던 것", "최고점"],
                "금액": ["가장 비쌌던 금액", "제일 많았던 액수"],
            }[f]
        )
        term = pick(
            {
                "high": [
                    high,
                    "최고치",
                    "가장 큰 기록",
                    "최대치",
                    "제일 큰 거",
                    "최고",
                    "최댓값",
                    "가장 높은 것",
                    "가장 큰 값",
                    "최대",
                ],
                "mean": ["평균값", "평균치", "평균", "평균 수치", "산술 평균"],
                "sum": [
                    "모두 더한 값",
                    "총합",
                    "합한 결과",
                    "합계",
                    "몽땅 더한 결과",
                    "합산 결과",
                    "총" + f,
                    "합",
                ],
            }[o]
        )
        action = pick(
            {
                "high": [
                    high + "만 보고 싶어",
                    "제일 큰 건 얼마야",
                    "딱 제일 큰 값 하나만 골라 줘",
                    "최고 얼마였지",
                    "가장 큰 결과를 알고 싶어",
                    "최고치가 궁금해",
                    "최댓값을 찾아 줘",
                    "최대가 어느 정도였는지 알려 줘",
                ],
                "mean": [
                    "평균이 어떻게 되는지 볼래",
                    "평균으로 치면 얼마야",
                    "평균 좀 부탁할게",
                    "평균 내면 어느 정도야",
                    "평균적으로 얼마나 되는지 보여 줘",
                    "평균값만 뽑아 줘",
                    "평균이 얼마였는지 궁금해",
                ],
                "sum": [
                    "다 합해 보면 얼마쯤 돼",
                    "합계를 알고 싶어",
                    "전부 더해서 보여 줘",
                    "모조리 합치면 얼마야",
                    "더했을 때 얼마나 되는지 궁금해",
                    "전부 합산할래",
                    "다 합쳐 봐",
                    "각각 더해 볼래",
                    "총 얼마였는지 알고 싶어",
                ],
            }[o]
        )
        late = pick(
            {
                "none": [
                    "다 넣어 줘",
                    "그냥 전부 쓰자",
                    "한 건도 빠뜨리지 말고",
                    "적는 대로 바로 갱신해 줘",
                    "하나씩 적어 놓을 거야",
                    "기록 추가도 가능하게",
                    "기록을 계속 보탤 수 있게 해 줘",
                ],
                "ge": [
                    f"{n}부터 계산에 넣을 거야",
                    f"{n}도 포함하고 그보다 큰 기록만 쓸게",
                    f"{n}보다 작은 건 제외해 줘",
                    f"{n}이거나 그보다 {REL[f][0]} 것만 쓸게",
                    f"{n}보다 적은 건 넣지 마",
                    f"{n} 미만인 값은 건너뛰어",
                    f"적어도 {n}은 돼야 해",
                    f"{n} 아래는 뺄게",
                    f"{n} 이상인 것들에 한해서",
                ],
                "gt": [
                    f"{n} 이하인 건 건너뛰어",
                    f"{n}은 넣지 말고 그보다 큰 것만",
                    f"{n}보다 클 때만 셀게",
                    f"{n}을 넘어야 해",
                    f"{n} 이하인 건 넣으면 안 돼",
                    f"{n}보다 {REL[f][0]} 기록에 한해서",
                    f"단 {n} 넘는 경우만",
                    f"{n}을 초과한 값만 넣을게",
                ],
            }[c]
        )
        cm = pick(
            {
                "none": [
                    "전부",
                    "여태 기록한 걸 다",
                    "몽땅",
                    "빠짐없이",
                    "남김없이",
                    "",
                ],
                "ge": [
                    f"{n}보다 작으면 빼고",
                    f"{n}보다 낮으면 제외하고",
                    f"{n} 미만은 건너뛰고",
                    f"{n}부터 넣어서",
                    f"{n} 이상을 골라",
                    f"{n}이거나 그 이상인 것만",
                    f"{n}도 포함해서 그 위로만",
                    f"{n}부터 다 모아",
                    f"{n}보다 크거나 같을 때만",
                    f"{n} 안 되는 건 빼고",
                    f"{n} 미만은 제외해",
                    f"{n}하고 같거나 더 큰 것만",
                ],
                "gt": [
                    f"{n} 넘는 경우에만",
                    f"딱 {n}인 건 제외하고 그 위만",
                    f"{n} 이하는 제외하고",
                    f"{n}은 넘겨야 하고",
                    f"{n}보다 클 때만",
                    f"{n} 초과에 한해서",
                    f"{n}보다 {REL[f][0]} 것들만 골라",
                    f"{n} 초과인 값들로만",
                    f"{n} 이상 말고 초과로",
                    f"{n}을 넘어야 하고",
                    f"{n} 이하를 빼고",
                ],
            }[c]
        )
        cut = {"ge": "이상", "gt": "초과", "none": ""}[c]
        write = pick(
            [
                "처음부터 계속",
                "한 번에 하나씩",
                "필요할 때마다",
                "잊지 않게",
                "생길 때마다",
                "바로바로",
                "몇 개든",
            ]
        )
        put = pick(
            [
                "기록해 놓을래",
                "입력해서 확인하려고",
                "적어 둘 거야",
                "추가할 수 있어야 돼",
                "적을 수 있게 해 줘",
                "등록할게",
                "저장할 수 있을까",
            ]
        )
        switch = pick(["아니다", "아니 잠깐", "아니지", "말고", "아니", "말고 말이야"])
        question = pick(
            [
                "어떻게 되지",
                "부탁해요",
                "바로 보고 싶어",
                "얼마야",
                "좀 보여 줘",
                "궁금한데",
                "알려 줘",
                "구할 수 있을까",
                "볼 수 있으면 좋겠어",
            ]
        )
        adjust = (
            f"{other} {cut} {switch} {n} {cut}만"
            if v
            else f"{pick(['최솟값', '개수', '중간값'])} {switch}"
        )
        altt = f"{'초과' if c == 'ge' else '이상'} 말고 {cut}"
        replace = f"{n} {altt}만 쓸게" if v else f"{obj} {write} {put}"
        special = f"{f} 중 {n} {cut}인 것만" if v else f"{obj} 전부"
        template = [
            f"{obj} {write} {put}. {team} {cm} {action}",
            f"{team} {f} {term} {question}. {late}",
            f"{team} {f} 기록해 둘게. {adjust} {term} {question}",
            f"{adv} {obj} 기록할 거야. {replace}. {action}",
            f"{subject} 여러 개 있어. {cm} {team} {action}",
            f"{adv} {special} 쓰면 {term} {question}. {obj} {write} {put}",
            f"{term} {question}. {team} {f} 얘기야. {late}",
            f"{adv} {obj} {cm} {action}. {obj} {write} {put}",
        ]
        return norm(template[j] + pick([".", "?"]))

    def hard(f, j):
        n = pick(["스물", "이십", "열", "십"])
        metric = pick(["평균", "합계", "최댓값", "누계", "최대값"])
        alt = pick(
            [
                "과목",
                "이름",
                "직원",
                "사람",
                "제품",
                "날짜",
                "학생",
                "종목",
                "장소",
                "동아리",
            ]
        )
        obj = OBJECTS[f]
        other = pick([o for o in OBJECTS if o != f])
        action = pick(
            ["평균을 내 줘", "다 더해 줘", "가장 큰 걸 보여 줘", "합계를 알려 줘"]
        )
        group = pick(["팀별로", "각 팀의", "팀마다", "", ""])
        extra = pick(
            [
                "읽어 줘",
                "엑셀에 저장해 줘",
                "다른 사람한테 보내 줘",
                "표시해 둬",
                "수정해 줘",
                "삭제해 줘",
                "달력에 올려 줘",
                "비교해 줘",
                "오름차순으로 보여 줘",
            ]
        )
        condition = pick(
            ["넘는", "보다 큰", " 이상인", " 이하인", "보다 작은", " 미만인", " 초과한"]
        )
        variation = pick(
            ["내가", "이번에는", "지금", "저기", "한번", "", "앞으로", "여태"]
        )
        return norm(
            variation
            + " "
            + [
                f"{obj} 기록해서 {alt}별로 {metric} 계산해 줄래",
                f"팀별 {f} {metric}가 {n}{condition} 경우에만 {extra}",
                f"{group} {f} 중에서 {n}{condition} 기록만 {extra}",
                f"{group} {f} {metric}도 보고 {pick(['최솟값', '중간값', '편차', '횟수'])}도 보고 싶어",
                f"{group} {obj} 매번 {pick(['절반으로', '두 배로', '세 배로', '반올림해서', '오를 빼고'])} 계산해서 {action}",
                f"{group} {f} {pick(['두 번째', '세 번째', '네 번째'])}로 큰 것만 보여 줘",
                f"{group} {obj} 적을 때마다 최근 {pick(['세', '다섯', '두', '열'])} 건만 모아서 {action}",
                f"{group} {f} 말고 {other}도 적을 테니까 둘의 차이를 보고 싶어",
                f"{group} {f} 중에 {n}하고 같은 것만 골라서 {action}",
                f"팀별 {f} {metric}를 구하고 가장 {pick(['높은', '큰', '낮은'])} 팀이 어디인지 궁금해",
                f"{group} {obj} {pick(['오십', '십오', '이십오', '스물다섯', '백', '이십일', '십이', '사십'])}부터 {action}",
                f"{group} {f} {metric} 알려 주고 나서 {extra}",
                f"{group} {obj} 한 번씩 입력하면서 {pick(['순위', '중앙값', '변화량', '최소', '분포', '개수'])}만 알고 싶어",
                f"{group} {obj} 모아 뒀다가 {pick(['주간', '월별', '하루', '이번 달', '지난 주'])} {metric} {extra}",
                f"{group} {f} {metric}가 얼마인지 보고 싶어. {n}보다 낮은 것만 쓸게",
                f"{group} {obj} {pick(['다 합친', '평균 낸'])} 다음에 {n} 넘는지 알고 싶어",
                f"{group} {f} {metric} 말고 {pick(['개수', '최솟값', '중간값'])} 보여 줘",
                f"{group} {obj} {n} 넘은 기록만 모을래. {pick(['거기서 가장 작은 값을 보여 줘', '그 개수를 알고 싶어', '그때마다 진동을 울려 줘'])}",
                f"{obj} 계속 적고 {pick(['팀 이름도 받아서', '사진도 찍고', '거기에 날짜도 쓰고', '설명도 넣고'])} {extra}",
                f"{group} {f} {metric} {pick(['가장 최근 기록만', '비어 있는 날은 영으로 채워', '중복을 빼고', '최근 일주일 것만', '첫 기록은 무시하고'])} 계산해 줘",
            ][j]
            + "."
        )

    output = []

    def add(fn, k=None):
        for _ in range(80):
            text = fn()
            if normal(text) not in seen:
                break
        assert normal(text) not in seen, text
        seen.add(normal(text))
        m = len(output)
        output.append(
            {
                "id": f"extend{m:04}",
                "split": "train" if k else "negative",
                "seed": 879000 + m,
                "voice": pick(VOICES),
                "text": text,
                "target": list(k) if k else None,
            }
        )

    import functools

    for j in range(8):
        for k in keys():
            add(functools.partial(positive, k, j), k)
    for _ in range(4):
        for f in OBJECTS:
            for j in range(20):
                add(functools.partial(hard, f, j))
    r.shuffle(output)
    return output


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, default=DATA / "extension.jsonl")
    opts = p.parse_args()
    batch = expansion()
    verify(batch, True)
    verify(
        batch
        + read(DATA / "dev.jsonl")
        + read(DATA / "contrast.jsonl")
        + read(DATA / "grow.jsonl")
        + old_prompts()
    )
    save(batch, opts.out)
