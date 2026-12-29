"""Counterfactual requests. The two sides share the same domain, speaker and style.

Only the grammatical scope changes. The training file records the family label
for learning. Neither the phrases nor the labels enter the serving process.
"""

import argparse
import random
from pathlib import Path

from adjacent import PRIOR

# isort: split
from common import keys, normal, read, save, verify
from study import prior

DOMAINS = {
    "점수": "과학 경진 대회|동아리 평가|워크숍|암산 대회|리듬 게임|실기 과제|강습 평가|체력 측정|사진 공모전|회화 시험|컬링|수학 경시대회|발표 심사|노래 대회|볼링|배구|다트|온라인 퀴즈",
    "시간": "문서 검토|부품 교체|전시 관람|버스 대기|반죽 숙성|응급실 대기|행사 준비|실내 운동|자전거 통근|영상 편집|경기 진행|영어 연습|수확 작업|출장 이동|기기 충전|강의 준비|달리기|합주 연습",
    "무게": "비행기 수하물|식품 포장지|새로 받은 소포|농구공|다 익은 자몽|인쇄 용지|연구용 시료|도시락|수거한 캔|보관 상자|찻잎|여행 짐|헬멧|넘겨받은 자재|고구마|부품|오븐용 반죽|교재",
    "금액": "재료비 결제|추가 후원|도서 주문|마을 장터 판매|식비 정산|출장비 청구|차량 수리|배송료 결제|상품 환불|강좌 등록|조합비 납부|예약금 입금|고객 기부|야외 행사 지출|영수증 청구|모금 행사 입금|교통비 결제|가구 구입",
}
UNITS = {"점수": "점", "시간": "분", "무게": "킬로", "금액": "달러"}
# Four training forms per family and a separately worded development request.
FAMILIES = [
    (
        "dispersion",
        "표준 편차가 얼마야|분산을 구해 봐|얼마나 흩어져 있는지 표준편차를 알려 줘|평균을 기준으로 표준 편차를 계산해 줘",
        "평균에서 얼마나 벗어나는지 표준 편차로 알려 줄래",
    ),
    (
        "range",
        "최대하고 최소의 차이를 구해 줘|가장 작은 수와 가장 큰 수의 차이가 궁금해|최댓값에서 최솟값을 빼면 얼마지|제일 큰 값이 제일 작은 값보다 얼마나 커",
        "최솟값과 최댓값 사이에 얼마나 차이가 나는지 계산해 줘",
    ),
    (
        "trim",
        "가장 큰 값 하나만 빼고 {result}|최저 기록 하나만 제외하고 {result}|양 끝의 값은 버리고 {result}|위아래 하나씩 덜어 낸 뒤 {result}",
        "제일 작은 것 하나를 빼고 나머지로 {result}",
    ),
    (
        "window",
        "마지막 다섯 건만 골라서 {result}|가장 최근에 적은 두 개만 {result}|처음 네 개를 뺀 뒤 {result}|최근 세 번만 따져서 {result}",
        "끝에서부터 직전 네 건으로만 {result}",
    ),
    (
        "batch",
        "세 건씩 묶어 {result}|네 개마다 끊어서 {result}|둘씩 짝을 지어서 {result}|열 건 단위로 나눠서 {result}",
        "다섯 개씩 한 묶음으로 보고 {result}",
    ),
    (
        "nested",
        "팀별 합계가 가장 큰 팀을 찾아 줘|팀별 평균 중에서 최고 기록을 알려 줘|팀마다 최댓값을 뽑고 그것만 합쳐 줘|팀별 합계들의 평균이 궁금해",
        "팀별로 평균을 낸 후 그 평균을 전부 더하면 얼마야",
    ),
    (
        "multiple",
        "평균하고 합계를 한꺼번에 보여 줘|최댓값도 알고 싶고 평균도 궁금해|총합에다 최고 기록까지 같이 구해 줘|평균이랑 최대를 둘 다 표시해 줘",
        "합계 옆에 최댓값도 같이 보고 싶어",
    ),
    (
        "interval",
        "십{unit} 미만만 모아서 {result}|이십{unit}보다 작은 것만 {result}|십{unit}부터 이십{unit} 사이만 {result}|이십{unit} 이하인 것만 {result}",
        "십{unit}은 넘고 이십{unit}을 넘지 않는 경우에만 {result}",
    ),
    (
        "change",
        "바로 앞 기록보다 얼마나 늘었어|처음과 마지막 값의 차이가 궁금해|전번보다 몇 퍼센트가 늘었지|맨 처음 값과 비교해 얼마나 줄었어",
        "직전 기록과 비교해서 얼마나 달라졌나 보여 줘",
    ),
    (
        "ranking",
        "상위 세 건을 뽑아 줘|두 번째로 큰 기록이 얼마야|순위대로 정렬해 줘|큰 것부터 세 개만 알려 줘",
        "높은 값부터 순서대로 다섯 줄을 보여 줘",
    ),
    (
        "effect",
        "합계를 내고 문자로 전송해 줘|평균을 선 그래프로 보여 줘|최댓값이 바뀔 때마다 소리로 알려 줘|총합을 계산해서 메일로 보내 줘",
        "평균을 계산한 다음 알림을 띄워 줘",
    ),
    (
        "partition",
        "요일마다 따로 {result}|담당자별로 {result}|장소별로 나눠서 {result}|달마다 분리해서 {result}",
        "지역이 같은 것끼리 모아서 {result}",
    ),
]
RESULTS = {
    "mean": "평균은 얼마야|평균값을 구해 줘|평균을 계산해 봐|평균을 알고 싶어",
    "sum": "전부 합치면 얼마지|모두 더해 줘|합계가 어떻게 돼|총합을 계산해 줘",
    "high": "가장 큰 값이 얼마야|최댓값을 구해 줘|최고 기록은 얼마야|최대가 궁금해",
}
CONTEXT = "기록을 볼 때|목록에서|자료를 입력하면|기록이 여러 개야|기록을 적어 뒀는데|기록에 대해|기록 좀 봐 줘|기록인데"
GROUP = "팀별로|팀마다 나눠서|같은 팀끼리|각 팀에서"
PREFIX = [
    "",
    "",
    "",
    "이번에",
    "나 지금",
    "혹시",
    "그럼",
    "한번",
    "참",
    "아까 모은",
    "방금 적은",
]
VOICES = ["F1", "F2", "F3", "M1", "M2", "M3"]


def make():
    rng = random.Random(61471)
    archive = prior() + read(PRIOR / "data/holdout.jsonl")
    used = {normal(row["text"]) for row in archive}
    choose = lambda choices: rng.choice(choices.split("|"))
    allowed = keys()
    out = []
    for family_id, (family, train, other) in enumerate(FAMILIES):
        for idx in range(40):
            dev = idx >= 32
            field = list(DOMAINS)[(idx + family_id) % 4]
            voice = (
                ("M4", "F4")[(idx + family_id + idx // 4) % 2]
                if dev
                else VOICES[(idx + family_id + idx // 4) % len(VOICES)]
            )
            group = bool(((idx // 4) + family_id) % 2)
            if family == "nested":
                group = True
            if family == "partition":
                group = False
            while True:
                op = rng.choice(list(RESULTS)) if family != "range" else "high"
                compare, value = "none", 0
                if family == "interval" or (
                    family in {"trim", "window", "batch", "partition"}
                    and rng.random() < 0.45
                ):
                    compare, value = rng.choice(
                        [("gt", 10), ("ge", 10), ("gt", 20), ("ge", 20)]
                    )
                target = (field, group, op, compare, value)
                if target not in allowed:
                    continue
                number = {10: "십", 20: "이십"}.get(value, "") + " " + UNITS[field]
                restrict = {
                    "none": rng.choice(
                        [
                            "",
                            "전체를 놓고",
                            "한 건도 빼지 말고",
                            "전부 모아",
                            "그대로",
                            "모든 기록을 포함해서",
                            "하나씩 넣어서",
                            "",
                        ]
                    ),
                    "gt": rng.choice(
                        [
                            f"{number} 초과만",
                            f"{number} 넘은 것만",
                            f"{number}보다 큰 기록만",
                        ]
                    ),
                    "ge": rng.choice(
                        [
                            f"{number} 이상만",
                            f"{number}부터 포함해서",
                            f"{number} 아래는 제외하고",
                        ]
                    ),
                }[compare]
                style = rng.choice(PREFIX)
                subject = choose(DOMAINS[field]) + " " + field
                prefix = " ".join(x for x in [style, subject, choose(CONTEXT)] if x)
                g = choose(GROUP) if group else ""
                result = choose(RESULTS[op])
                form = other if dev else train.split("|")[idx // 8]
                incompatible = form.format(unit=" " + UNITS[field], result=result)
                both = [
                    " ".join(x for x in (prefix, g, restrict, result) if x),
                    " ".join(
                        x
                        for x in (prefix, g if family != "nested" else "", incompatible)
                        if x
                    ),
                ]
                if len({normal(t) for t in both} - used) == 2:
                    break
            for side, text in enumerate(both):
                n = len(out)
                out.append(
                    {
                        "id": f"scope{n:04}",
                        "split": "dev" if dev else ("negative" if side else "train"),
                        "voice": voice,
                        "seed": 1328100 + n,
                        "text": text,
                        "family": family,
                        "target": None if side else list(target),
                    }
                )
                used.add(normal(text))
    verify(archive + out)
    training = [r for r in out if r["split"] != "dev"]
    verify(training, training=True)
    assert len(out) == 960 and len(training) == 768
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("output", type=Path)
    save(make(), p.parse_args().output)
