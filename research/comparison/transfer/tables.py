"""Build the transfer tables from the original answer log and browser replay."""

import argparse
from statistics import median

from analyze import ARMS, HERE, TARGETS, key, loads, records, report
from report import NAMES as ORIGINAL
from report import seconds, table

NAMES = {**ORIGINAL, "compact": "Daero compact"}
ROOT = HERE.parents[2]
SOURCE = ROOT / "research/results/comparison"


def headline(s):
    n = s["matchedGoals"]
    return table(
        "형식|10초 내|15초 내|30초 내|최종 통과|생성 p50|생성 p95",
        (
            [
                NAMES[a],
                *(str(x["within"][t]) + "/" + str(n) for t in ("10", "15", "30")),
                str(x["final"]) + "/" + str(n),
                seconds(x["doneMs"]["p50"], True),
                seconds(x["doneMs"]["p95"], True),
            ]
            for a in ARMS
            for x in [s["byArm"][a]]
        ),
    )


def pairs(s):
    for a, p in s["pairs"].items():
        final = p["final"]
        yield [
            NAMES[a],
            *(len(final[k]) for k in ("wins", "losses", "both", "neither")),
            f"{final['gap']:+d}",
            p["deltaTokens"]["p50"],
            seconds(p["deltaDoneMs"]["p50"], True),
        ]


def order(raw):
    rows = {key(y): y for y in records(raw) if y["event"] == "trial"}
    ids = [g["id"] for g in loads(HERE / "goals.json")]
    for a in ARMS:
        if a == "compact":
            continue
        for first in (True, False):
            selection = [
                (rows[i, "compact"], rows[i, a])
                for i in ids
                if (rows[i, "compact"]["utc"] < rows[i, a]["utc"]) == first
            ]
            common = [
                (x, y)
                for x, y in selection
                if x["score"]["passed"] and y["score"]["passed"]
            ]

            def delta(items, field):
                values = [x[field] - y[field] for x, y in items]
                return seconds(median(values) if values else None, True)

            yield [
                NAMES[a],
                "먼저" if first else "나중",
                len(selection),
                delta(selection, "doneMs"),
                len(common),
                delta(common, "actionMs"),
            ]


def build(folder):
    raw = folder / "three.jsonl"
    replay = folder / "three-replay.jsonl"
    s = report(raw, replay, SOURCE / "six/qwen.jsonl")
    assert s == loads(folder / "three.json")
    assert s["matchedGoals"] == 24 and not s["unanswered"] and not s["unstarted"]
    assert s["rerunRows"] == 96
    assert not s["observationDifferences"], "Disclose mismatched observations"
    reduction = s["relativeMedianReduction"]
    target = "충족" if s["targetMet"] else "미충족"
    passes = s["pairs"]["genlet"]["final"]["gap"]
    parts = [
        "# 세 입력 요청 24개 · 원문 재집계",
        "[연구 요약](README.md) · [실행 전 계획](PROTOCOL.ko.md) · [원시 자료](../../results/comparison/transfer) · [명령](REPRODUCE.md)",
        "## 사전 목표",
        f"Daero program 대비 compact의 생성 완료 시간 중앙값 감소율은 **{reduction:.2%}**, 최종 통과 수 차이는 **{passes:+d}건**이다. 두 조건을 함께 적용한 판정은 **{target}**이다. 모든 시간 안의 통과 수는 보조 지표다.",
        headline(s),
        "## 출력 길이와 소요 시간",
        "첫 텍스트와 생성 시간에는 실패도 포함한다. 토큰 수는 모델 원문을 같은 토크나이저로 다시 센 값이다. 조작 시간은 모든 검사를 통과한 답만 포함하므로 성공 수가 다른 두 형식의 속도를 직접 비교하는 지표로 쓰기 어렵다.",
        table(
            "형식|1초 내|60초 내|토큰 p50|최초 텍스트 p50|생성 p50|통과 건의 조작 p50",
            (
                [
                    NAMES[a],
                    x["within"]["1"],
                    x["within"]["60"],
                    x["tokens"]["p50"],
                    *(
                        seconds(x[k]["p50"], True)
                        for k in ("firstMs", "doneMs", "actionMsOnPass")
                    ),
                ]
                for a in ARMS
                for x in [s["byArm"][a]]
            ),
        ),
        "## 같은 문항의 차이",
        "최종 판정의 네 가지 조합과 전체 24건의 문항별 차이 중앙값이다. 차이는 compact에서 상대를 뺀 값이다.",
        table(
            "상대|compact만|상대만|둘 다|둘 다 실패|통과 차이|토큰 차이 p50|생성 시간 차이 p50",
            pairs(s),
        ),
        "다음은 순서가 불균형한 영향을 확인하는 사후 분석이다. 생성 시간 차이는 모든 시도에서, 조작 시간 차이는 양쪽이 모두 통과한 시도에서 계산했다.",
        table(
            "상대|compact 실행|전체|생성 차이 p50|공통 통과|첫 조작 차이 p50",
            order(raw),
        ),
        "## 연산 횟수별 최종 통과",
        table(
            "연산 수|" + "|".join(NAMES[a] for a in ARMS),
            (
                [ops + "회", *(str(values[a]["final"]) + "/8" for a in ARMS)]
                for ops, values in s["byComplexity"].items()
            ),
        ),
        "## 첫 번째 실패 이유",
        "명칭에는 순서와 결과 이름도 포함한다. 각 응답은 처음 걸린 한 항목에만 센다.",
    ]
    reasons = [
        "generation",
        "gate",
        "browser",
        "labels",
        "initial",
        "first",
        "arithmetic",
        "pass",
    ]
    for row in s["byArm"].values():
        assert set(row["reason"]) <= set(reasons)
        assert sum(row["reason"].values()) == 24
    parts.append(
        table(
            "형식|생성|문법 제한|화면|명칭|초기값|첫 조작|후속 계산|통과",
            (
                [NAMES[a], *(s["byArm"][a]["reason"].get(k, 0) for k in reasons)]
                for a in ARMS
            ),
        )
    )
    p = s["portable"]
    n = len(p["compiled"])
    parts.extend(
        [
            "## 같은 compact 원문의 이식성",
            f"compact 응답 24건 중 {n}건이 컴파일됐다. 저장한 원문에서 각 실행기용 명세를 만들고, 입력 세 개와 결과를 같은 순서로 검사했다. 이 표는 모델이 다른 형식을 직접 생성했을 때의 통과 수나 소요 시간이 아니다.",
            table(
                "변환 대상|컴파일 성공분 중 통과|전체 통과|Daero와 최종 판정 불일치",
                (
                    [
                        NAMES[a],
                        f"{count}/{n}" if n else "—",
                        f"{count}/24",
                        len(p["differentVerdicts"][a]),
                    ]
                    for a in TARGETS
                    for count in [len(p["passed"][a])]
                ),
            ),
        ]
    )
    return "\n\n".join(parts) + "\n", headline(s)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    p.add_argument("--brief", action="store_true")
    args = p.parse_args()
    body, brief = build(SOURCE / "transfer")
    if args.check:
        assert body == (HERE / "TABLES.md").read_text()
        assert brief in (HERE / "README.md").read_text()
        print(
            "Verified 96 transfer answers, paired tables and all three renderer replays."
        )
    elif args.brief:
        print(brief)
    else:
        print(body, end="")
