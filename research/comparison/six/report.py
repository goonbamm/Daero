"""Rebuild the archived tables in memory. Python 3.12+, no ML dependencies."""

import argparse
from datetime import datetime
from pathlib import Path

import audit
import diagnostics
import progress
import review
import signs
from markdown_table import table
from run import records
from stats import EXTERNAL
from suite import ARMS, HERE, ROOT, SMALL, loads

EVIDENCE = ROOT / "research/results/comparison/six"
NAMES = dict(
    zip(
        ARMS + SMALL,
        (
            "Daero program",
            "OpenUI Lang",
            "json-render",
            "A2UI · Lit",
            "Daero outline",
            "Flow",
            "Flow · 403",
        ),
        strict=True,
    )
)


def schedule_margins(path, timeline):
    """Replay both admission rules at the recorded starts, with no outcomes."""
    events = list(records(path))
    cutoff = datetime.fromisoformat(events[0]["until"])
    starts = [datetime.fromisoformat(r["utc"]) for r in events if r["event"] == "begin"]
    batches = starts[:: len(ARMS)]
    assert len(batches) == len(timeline["groups"]) == 48
    margins = []
    for index, start in enumerate(batches):
        left = (cutoff - start).total_seconds()
        recent = timeline["groups"][index - 1]["recentMeanSeconds"] if index else 240
        margins.append((left - 250, left - recent - 10))
    # The logged UTC and rolling durations are rounded to milliseconds.
    assert all(min(row) > 0.01 for row in margins)
    return [min(xs) for xs in zip(*margins, strict=True)]


def verify(folder):
    if not __debug__:
        raise RuntimeError("Assertions must be enabled")
    for name in ("qwen", "small"):
        report = folder / f"{name}.json"
        summary = loads(report)
        assert summary["matchedGoals"] == 48 and not summary["missing"]
        assert summary["mode"] == name
        checked = audit.check(
            folder / f"{name}.jsonl", folder / f"{name}-replay.jsonl", report
        )
        assert checked == loads(folder / f"{name}-audit.json")
        assert not any(checked["differences"].values())
        assert checked["trials"] == checked["primaryAgreement"] == checked["replayed"]
    path = folder / "qwen.jsonl"
    timeline = progress.checkpoints(path)
    assert timeline == loads(folder / "progress.json")
    schedule_margins(path, timeline)
    dig = diagnostics.analyze(path)
    assert dig == loads(folder / "diagnostics.json")
    votes = [folder / f"votes-{i}.json" for i in (1, 2)]
    labels = review.collect(path, votes)
    assert labels == loads(folder / "review.json")
    signs.run(path, loads(folder / "signs.json"))
    return loads(folder / "qwen.json"), loads(folder / "small.json"), dig, labels


def seconds(ms, ko=False):
    return "—" if ms is None else f"{ms / 1000:.2f}" + ("초" if ko else " s")


def headline(study, ko):
    def make(arm):
        s = study["arms"][arm]
        return [
            NAMES[arm],
            *(f"{s['within'][t]}/48" for t in ("10", "30", "60")),
            f"{s['final']}/48",
            *(seconds(s["doneMs"][p], ko) for p in ("p50", "p95")),
        ]

    titles = (
        "출력 형식|10초 내|30초 내|60초 내|최종 통과|생성 p50|생성 p95"
        if ko
        else "Format|By 10 s|By 30 s|By 60 s|Final passes|Generation p50|Generation p95"
    )
    return table(titles, map(make, ARMS))


def gate_sensitivity(q, labels):
    assert labels["source"] == q["source"]
    bounds = labels["bounds"]
    extra = labels["openui"]
    arm = bounds["openui"]
    assert not extra["timedPassesMeasuredForNewAdmissions"]
    assert (
        arm["final"] + len(extra["additionalPasses"]) == extra["finalWithQuotedLabels"]
    )
    assert len(extra["additionalPasses"]) == extra["newlyAdmitted"] == arm["gates"]

    def row(name):
        b = bounds[name]
        assert b["final"] == q["arms"][name]["final"]
        assert b["passedBy30"] == q["arms"][name]["within"]["30"]
        return [
            NAMES[name],
            b["gates"],
            seconds(b["minDoneMs"], True),
            b["passedBy30"],
            b["ceilingBy30IfOnlyGateChanges"],
            b["final"],
            b["ceilingFinalIfOnlyGateChanges"],
        ]

    return [
        "## 문법 검사로 거절한 답",
        (
            f"OpenUI의 명칭에 단위 기호와 문장부호를 허용한 [추가 브라우저 검사](../../results/comparison/six/labels.json)에서 원문 {extra['newlyAdmitted']}개가 모두 통과했다. "
            f"이때 OpenUI의 최종 통과는 {extra['finalWithQuotedLabels']}개다. 원래의 조작 시각이 없어 30초 점수는 "
            f"{arm['passedBy30']}~{arm['ceilingBy30IfOnlyGateChanges']}개 범위만 알 수 있다. 나머지 표는 처음 고정한 판정을 유지한다."
        ),
        "아래의 상한은 다른 판정을 그대로 두고 문법 검사로 거절한 답이 모두 통과한다고 가정한 값이다. 30초 상한에서는 생성이 30초 안에 끝난 경우만 더했다. 최단 생성은 각 형식의 전체 48건에서 구했다.",
        table(
            "형식|문법 거절|최단 생성|30초 내|30초 상한|최종|최종 상한",
            map(row, ARMS),
        ),
    ]


def details(q, small, d, r, labels):
    parts = [
        "# Daero · 48문항 전체 집계",
        "[해석과 재현](README.md) · [채점 규칙](PROTOCOL.ko.md) · [원본 실행 자료](../../results/comparison/six) · [표 생성 코드](report.py)",
        "## 시간 안에 작동한 앱",
        "모든 조작을 통과한 앱에서만 최초 입력 변경을 관측한 시각을 사용한다. 생성 시간에는 실패한 시도도 포함한다. 마지막 행은 보조 형식이다.",
        headline(q, True),
        *gate_sensitivity(q, labels),
        "## Daero program과의 짝 비교",
        "30초에 통과한 형식에 따라 네 칸으로 구분한다. 차이는 Daero program에서 상대를 뺀 값이다. 최종 차이는 시간 조건을 풀었을 때의 차이다. Holm 보정은 세 외부 비교에만 적용한다.",
    ]
    pairs = q["pairs"]

    def line(a):
        p = pairs[a]
        x = p["within30"]
        return [
            NAMES[a],
            *(len(x[k]) for k in ("wins", "losses", "both", "neither")),
            f"{x['gap']:+d}",
            f"{p['final']['gap']:+d}",
            f"{x['exactP']:.4g}",
            f"{p['holmP']:.4g}",
            "충족" if p["supported"] else "보류",
        ]

    parts.append(
        table(
            "상대|Daero만|상대만|둘 다|둘 다 실패|30초 차이|최종 차이|양측 p|Holm p|우위 기준",
            map(line, EXTERNAL),
        )
    )
    parts.extend(
        [
            "두 형식이 모두 최종 통과한 요청만 모았다. 각 형식의 첫 조작 시간 중앙값과 문항별 시간 차이의 중앙값을 구분한다. 차이가 음수면 Daero가 더 빨랐다.",
            table(
                "상대|공통 통과|Daero가 더 빠름|Daero p50|상대 p50|문항별 차이 p50",
                (
                    [
                        NAMES[a],
                        len(p["final"]["both"]),
                        d["pairs"][a]["earlierOnCommon"],
                        *(
                            seconds(p["pairedActionMs"][k]["p50"], True)
                            for k in ("genlet", a)
                        ),
                        seconds(p["pairedDeltaMs"]["p50"], True),
                    ]
                    for a in EXTERNAL
                    for p in [pairs[a]]
                ),
            ),
            "## 요청 유형별 30초 통과 수",
        ]
    )
    cats = {
        "add": "덧셈",
        "sub": "뺄셈",
        "mul": "곱셈",
        "div": "나눗셈",
        "two": "연산 2회",
        "many": "연산 3~4회",
    }
    parts.append(
        table(
            "유형|" + "|".join(NAMES[a] for a in ARMS),
            (
                [cat + f" ({b['total']})", *(b["arms"][a]["within30"] for a in ARMS)]
                for k, cat in list(cats.items())
                + [("A", "작성자 A"), ("B", "작성자 B")]
                for b in [q["groups"]["category" if k in cats else "author"][k]]
            ),
        )
    )
    parts.extend(
        [
            "## 수식이 반복된 영향",
            "수식군 20개를 같은 비중으로 평균한 30초 성공률 차이와 한 군씩 제외한 요청 수 차이의 범위다. 마지막 열은 같은 군에 속한 문항의 승패를 함께 뒤집었을 때 관측한 차이 이상이 나올 비율이다. 군 단위 교환을 가정한 사후 민감도 점검이며 우위 판정에 사용하지 않는다.",
            table(
                "상대|수식군 평균 차이|한 군 제외 최솟값|최댓값|군별 부호 반전 p",
                (
                    [
                        NAMES[a],
                        f"{p['macroGap30'] * 100:+.2f}%p",
                        min(gaps),
                        max(gaps),
                        f"{d['pairs'][a]['flipWholeFormulaP']:.4g}",
                    ]
                    for a in EXTERNAL
                    for p in [pairs[a]]
                    for gaps in [p["leaveOneFamilyOut30"].values()]
                ),
            ),
            "## 출력과 대기 시간",
            "토큰은 원문을 다시 토큰화한 수다. 마지막 열만 최종 통과 앱에 한정하고, 응답 종료에서 첫 조작 관측까지 같은 시계로 잰다. 각 열의 중앙값을 더하면 전체 시간의 중앙값과 달라질 수 있다.",
            table(
                "형식|1초 내 성공|토큰 p50|첫 텍스트 p50|생성 완료 p50|완료 후 첫 조작 p50",
                (
                    [
                        NAMES[a],
                        s["within"]["1"],
                        s["tokens"]["p50"],
                        seconds(s["firstMs"]["p50"], True),
                        seconds(s["doneMs"]["p50"], True),
                        seconds(d["arms"][a]["doneToActionOnPassMs"]["p50"], True),
                    ]
                    for a in ARMS
                    for s in [q["arms"][a]]
                ),
            ),
            "## 시간을 다르게 잡으면",
            "30초가 주 기준이다. 다른 시간과 접두어 복원을 포함한 수치는 사후 점검이다. 각 행의 분모는 48이다. 최초 실행 시 모델 적재와 접두어 준비는 모든 열에서 제외했다.",
            table(
                "형식|20초|25초|30초|32초|45초|90초|복원 포함 30초",
                (
                    [
                        NAMES[a],
                        *(v["within"][k] for k in ("20", "25", "30", "32", "45", "90")),
                        v["by30WithPrefixRestore"],
                    ]
                    for a in ARMS
                    for v in [d["arms"][a]]
                ),
            ),
            "## 실행 순서별 차이",
            "형식 순서를 한 칸씩 회전하므로 첫 자리 순환과 별개로 형식 쌍의 선후 빈도는 다르다. 30초 통과 수 차이는 해당 순서로 실행한 모든 문항을 포함한다. 시간 차이는 그중 두 형식이 모두 최종 통과한 문항의 첫 조작 시각 차이 중앙값이다.",
            table(
                "상대|Daero 실행 순서|문항|30초 차이|공통 통과|시간 차이",
                (
                    [
                        NAMES[a],
                        "먼저" if side == "first" else "나중",
                        v["n"],
                        f"{v['gap']:+d}",
                        v["deltaOnBothMs"]["n"],
                        seconds(v["deltaOnBothMs"]["p50"], True),
                    ]
                    for a in EXTERNAL
                    for side, v in d["pairs"][a]["orderSensitivity"].items()
                ),
            ),
            "## 실패 원인",
            "한 응답에 여러 문제가 있으면 채점기가 먼저 보고한 한 가지를 센다. 명칭은 입력 순서, 입력명, 결과명 오류를 포함한다. 생성은 제한 초과 등을 포함한다.",
        ]
    )
    keys = [
        ("generation",),
        ("gate",),
        ("browser",),
        ("inputs", "output", "order"),
        ("initial",),
        ("first",),
        ("arithmetic",),
        ("pass",),
    ]

    def failure(a):
        reasons = q["arms"][a]["reason"]
        assert set(reasons) <= set().union(*keys)
        return [NAMES[a], *(sum(reasons.get(k, 0) for k in group) for group in keys)]

    parts.extend(
        [
            table(
                "형식|생성|문법 제한|화면|명칭|초기값|첫 조작|후속 계산|통과",
                map(failure, ARMS),
            ),
            "## 입력 순서와 숫자 동작",
            "첫 열은 최종 통과다. 명칭에 맞춰 입력은 순서가 뒤집힌 경우에만 같은 원문을 재실행한다. 수치 전부는 원래 입력 순서를 유지하되 이름 채점을 제외한다. 후속 계산만은 초기값과 첫 변경도 제외하고 네 쌍, 값 유지, 개별 변경을 검사한다. 조건이 서로 달라 각 열의 수를 합산할 수 없다.",
            table(
                "형식|순서 고정|명칭에 맞춰 입력|수치 전부|후속 계산만",
                (
                    [
                        NAMES[a],
                        v["final"],
                        v["byLabel"],
                        d["arms"][a]["behaviorAll"],
                        v["numerical"],
                    ]
                    for a in ARMS
                    for v in [q["arms"][a]]
                ),
            ),
            "## 이름 판정 민감도",
            f"[가림 검토](REVIEW.ko.md) 대상은 모든 수치 검사를 통과한 {r['expandedTrials']}건이다. 동일한 요청과 명칭을 합친 {r['uniqueVisibleCases']}개 중 {r['equalVotes']}개에서 두 AI 평가자의 판정이 같았다. 대조 {r['controlCount']}개 중 각각 {r['controlMatches'][0]}개와 {r['controlMatches'][1]}개를 맞혔다. 주 결과를 바꾸지 않는다.",
            table(
                "형식|수치 전부 통과|고정 채점|두 평가자 모두 인정|둘 다 인정·30초 내|보류 또는 불일치",
                (
                    [
                        NAMES[a],
                        v["behaviorCorrect"],
                        v["strict"],
                        v["bothAccept"],
                        v["bothAcceptBy30"],
                        len(v["uncertainOrSplit"]),
                    ]
                    for a in ARMS
                    for v in [r["byArm"][a]]
                ),
            ),
            "## 별도 시험 · 228K 모델",
            "두 모델의 직접 예측으로 만든 계산 앱을 같은 브라우저에서 검사했다. 계산만은 이름, 초기값과 첫 편집을 제외하고 네 번의 입력, 마지막 값 유지와 개별 편집을 검사한다. 전체 검사 시간은 거절과 실패도 포함하므로 올바른 앱이 준비되는 시간을 뜻하지 않는다.",
            table(
                "모델|1초 내 성공|최종 통과|계산만|거절|지원 밖 형태|기타 실패|전체 검사 p50",
                (
                    [
                        NAMES[a],
                        s["within"]["1"],
                        s["final"],
                        s["numerical"],
                        s["reason"].get("declined", 0),
                        s["reason"].get("shape", 0),
                        sum(
                            v
                            for k, v in s["reason"].items()
                            if k not in ("declined", "shape", "pass")
                        ),
                        f"{s['checkedMsAll']['p50']:.2f} ms",
                    ]
                    for a in SMALL
                    for s in [small["arms"][a]]
                ),
            ),
        ]
    )
    return "\n\n".join(parts) + "\n"


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=EVIDENCE)
    p.add_argument("--check", action="store_true")
    p.add_argument("--brief", choices=["ko", "en"])
    args = p.parse_args()
    study = (*verify(args.folder), loads(args.folder / "labels.json"))
    if args.check:
        assert details(*study) == (HERE / "TABLES.md").read_text(encoding="utf-8")
        for lang, readme in enumerate(("README.md", "README.ko.md")):
            assert headline(study[0], bool(lang)) in (ROOT / readme).read_text(
                encoding="utf-8"
            )
        print(
            "Verified 336 trials, their replays, secondary diagnostics and both README tables."
        )
    elif args.brief:
        print(headline(study[0], args.brief == "ko"))
    else:
        print(details(*study), end="")
