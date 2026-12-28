"""Report the overlap of reference tasks with training before counting passes."""

import argparse
import sys
from collections import defaultdict
from statistics import median

import inspect_cases as audit
from inspect_cases import ARMS, AXES, HERE, report, s

sys.path.insert(0, str(s.prior.previous.COMPARISON / "six"))
from markdown_table import table

MODELS = "공개 Flow|문장과 구절|위치 분류|위치 표시"
NAMES = {"mean": "평균", "sum": "합계", "count": "건수", "min": "최소", "max": "최대"}


def classify(counts):
    if not any(counts):
        return "다섯 기준 모두 불일치"
    if all(counts):
        return "다섯 기준 모두 일치"
    return "일부 기준만 일치"


def cue(row):
    hits = list(row["metricCues"].values())
    assert hits
    if all(hits):
        return "모든 집계"
    return "일부 집계" if any(hits) else "해당 없음"


def counts(items):
    return [len(items), *(sum(a in r["passes"] for r in items) for a in ARMS)]


def types(items, arm=None):
    return {r["type"] for r in items if arm is None or arm in r["passes"]}


def signature(g):
    return g["condition"], g["scope"], tuple(sorted(g["metrics"]))


def matches_checked(data):
    goals, attempts, _ = report.attempts()
    assert data["source"] == s.digest(report.TRIALS) and data["axes"] == AXES
    rows = data["cases"]
    assert set(rows) == {k for k, g in goals.items() if not g.get("external")}
    assert types(rows.values()) == data["signatures"].keys()
    for tag, row in rows.items():
        assert row["passes"].keys() == {
            a for a in ARMS if attempts[a][tag]["score"]["verdict"] == "pass"
        }
        assert len(row["matches"]) == len(AXES)
        for p in row["passes"].values():
            # Do not give credit based on the target without checking the actual app.
            assert p["type"] == row["type"] and p["matches"] == row["matches"], tag
    return goals, rows


def make(data):
    goals, rows = matches_checked(data)
    by_match = defaultdict(list)
    by_cue = defaultdict(list)
    by_type = defaultdict(list)
    for k, r in rows.items():
        by_match[classify(r["matches"])].append(r)
        by_cue[cue(r)].append(r)
        by_type[r["type"]].append(k)

    def grouped(groups):
        return table(
            "구분|문항|" + MODELS,
            [[title, *counts(group)] for title, group in groups.items()],
        )

    pair = [r for r in rows.values() if r["pair"]]
    strict = [r for r in rows.values() if not any(r["matches"])]
    by_match = dict(sorted(by_match.items()))
    overall = grouped({"전체": rows.values(), **by_match})
    details = grouped(
        {
            "제외했던 조합": pair,
            "그중 이상과 최대": [r for r in pair if r["pair"] == ["W2"]],
            "그중 초과와 건수": [r for r in pair if r["pair"] == ["W4"]],
            "다섯 기준 불일치 중 두 통계": [
                r for r in strict if len(r["metricCues"]) == 2
            ],
        }
    )
    coverage = table(
        "구분|구조|" + MODELS,
        [
            [title, len(types(g)), *(len(types(g, a)) for a in ARMS)]
            for title, g in [
                ("전체", rows.values()),
                ("제외했던 조합", pair),
                *by_match.items(),
            ]
        ],
    )
    groups = []
    for label, tags in sorted(by_type.items()):
        assert len({signature(goals[k]) for k in tags}) == 1
        assert len({tuple(rows[k]["matches"]) for k in tags}) == 1
        g = goals[tags[0]]
        m = {None: "없음", "gt": "초과", "ge": "이상"}[g["condition"]]
        scope = "이름별" if g["scope"] == "group" else "전체"
        names = "·".join(NAMES[x] for x in g["metrics"])
        groups.append(
            [
                label,
                f"{m} / {scope} / {names}",
                " ".join(map(str, rows[tags[0]]["matches"])),
                *counts([rows[t] for t in tags]),
                " ".join(tags),
            ]
        )
    shape_table = table(
        "구조|조건 / 범위 / 통계|일치 행 수 5종|문항|" + MODELS + "|요청", groups
    )
    records = []
    similarities = []
    for tag, row in rows.items():
        r = row["nearest"]
        value = r["intersection"] / r["union"]
        similarities.append(value)
        records.append(
            [
                tag,
                row["type"],
                *("✓" if a in row["passes"] else "—" for a in ARMS),
                r["row"],
                f"{value:.3f}",
                " · ".join(
                    NAMES[k] + " (" + (", ".join(v) or "—") + ")"
                    for k, v in row["metricCues"].items()
                ),
            ]
        )
    per_case = table(
        "요청|구조|" + MODELS + "|최근접 행|유사도|집계별 일치 표현", records
    )
    assert not any(r["whole"] for r in rows.values())
    return f"""# 학습 자료와의 대조 결과

[해석과 한계](README.md) · [요청](../local/goals.json) · [원래 통과 판정](../local/results/first.jsonl) · [구조와 문항별 일치 수](matches.json) · [표 생성](summarize.py)

## 요청 수와 각 모델의 통과 수

정답 구조를 기준으로 전체 64개를 나눴다. 아래 두 표는 일부 문항을 공유한다. 분모에는 오답과 거절도 들어 있다.

{overall}

{details}

## 서로 다른 구조 중 한 번 이상 맞힌 수

요청한 집계 전체와 기록 추가에 필요한 부분의 구조가 같으면 하나로 묶었다. 문항이 겹치는 행은 더할 수 없다.

{coverage}

## 구조별 통과 수

일치한 학습 행 수를 왼쪽부터 그래프 연결, 그래프 연산 집합, 실행 코드 구조, 실행 코드 연산 집합, 필수 부분 구조 순으로 표시했다. 같은 구조에 속한 정답들은 각각 같은 다섯 수를 보였다. 통과한 모든 실제 프로그램의 필수 부분 구조와 다섯 가지 일치 수 역시 해당 정답과 같았다.

{shape_table}

## 표현의 겹침

추가 위치 학습에 사용한 구절 336개 가운데 구절 전체가 그대로 들어간 요청은 없었다. 대괄호로 표시한 핵심 표현은 아래와 같이 겹쳤다. 통계별로 해당 통계의 핵심 표현 중 하나라도 요청에 포함되면 일치로 센다. 어절 경계를 무시하고 ‘합’ 같은 한 글자도 허용하므로 우연히 일치할 수 있다. 이 표에서는 그룹 표현을 세지 않는다.

{grouped(by_cue)}

## 각 요청과 가장 가까운 훈련 문장

모든 문항의 첫 결과를 표시한다. ✓는 동작 검사 통과, —는 실패 또는 거절이다. 최근접 행은 [기존 학습 입력](../factors/examples.py)의 released 배열에서 1부터 센 위치다. 정규화한 세 글자 조각 집합의 자카드 유사도가 동률이면 앞선 문장을 쓴다. 문항별 최대 유사도는 중앙값 {median(similarities):.3f}, 최댓값 {max(similarities):.3f}로 나타났다.

{per_case}
"""


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Enable assertions")
    content = make(s.read(audit.ARCHIVE))
    if args.check:
        assert content == (HERE / "TABLES.md").read_text()
        print("Reference and actual overlap profiles agree for every passing program.")
    else:
        print(content, end="")
