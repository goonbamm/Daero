"""Account for every gate exclusion in the five original calculator formats."""

import argparse
import hashlib
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TRIAL = HERE.parents[1] / "results/comparison/six"
sys.path.insert(0, str(HERE.parent / "six"))
from markdown_table import table

NAMES = {
    "genlet": "Daero program",
    "openui": "OpenUI Lang",
    "jsonRender": "json-render",
    "a2ui": "A2UI · Lit",
    "outline": "Daero outline",
}
CLASSES = {
    "unused-state": "미사용 상태",
    "invalid-json": "JSON 해석 실패",
    "expression": "계산식·결과 속성",
    "catalog": "등록되지 않은 카탈로그",
    "labels": "표시 명칭",
    "outline": "명세 컴파일 실패",
}
RESULT = {
    "initial": "초기값 오류",
    "browser": "렌더러 오류",
    "pass": "통과",
    "blocked": "실행 불가",
}


def verify_json(case, text):
    # The native reader keeps the last key in an object. Flag duplicates.
    duplicates = set()

    def pairs(entries):
        result = {}
        for k, v in entries:
            if k in result:
                duplicates.add(k)
            result[k] = v
        return result

    try:
        parsed = json.loads(text, object_pairs_hook=pairs)
    except json.JSONDecodeError:
        assert case["kind"] == "invalid-json" and case["score"] is None
    else:
        assert parsed == json.loads(text)
        assert case["kind"] != "invalid-json" and case["score"] is not None
    return ", ".join(sorted(duplicates)) or "—"


def make():
    raw = (TRIAL / "qwen.jsonl").read_bytes()
    labels = json.loads((TRIAL / "labels.json").read_bytes())
    check = json.loads((HERE / "observations.json").read_bytes())
    assert labels["source"] == check["source"] == hashlib.sha256(raw).hexdigest()
    assert labels["bundle"] == check["bundle"]
    assert check["originalEditTimesForRejections"] is False
    assert labels["openui"]["timedPassesMeasuredForNewAdmissions"] is False
    observed = {(c["arm"], c["id"]): c for c in check["checks"]}
    assert len(observed) == len(check["checks"]) == 21
    for c in labels["openui"]["observations"]:
        observed["openui", c["id"]] = c | {"kind": "labels"}
    assert len(observed) == 25
    cases, totals = [], []
    rows = [
        (i, r)
        for i, line in enumerate(raw.splitlines(), 1)
        if (r := json.loads(line))["event"] == "trial"
    ]
    assert len(rows) == 240
    for arm, title in NAMES.items():
        trials = [(i, r) for i, r in rows if r["arm"] == arm]
        assert len(trials) == len({r["id"] for _, r in trials}) == 48
        accepted = [r for _, r in trials if r["score"]["passed"]]
        timed = sum(r["actionMs"] <= 30000 for r in accepted)
        excluded = [(i, r) for i, r in trials if r["score"]["reason"] == "gate"]
        info = labels["bounds"][arm]
        assert len(accepted) == info["final"] and timed == info["passedBy30"]
        assert len(excluded) == info["gates"]
        recovered = possible = 0
        for line, row in excluded:
            key = (arm, row["id"])
            assert row["actionMs"] is None
            assert hashlib.sha256(row["raw"].encode()).hexdigest() == row["sha256"]
            duplicates = "—"
            if arm == "outline":
                kind, reason = "outline", "blocked"
            else:
                entry = observed.pop(key)
                assert (
                    entry["sha256"] == row["sha256"]
                    and entry["doneMs"] == row["doneMs"]
                )
                kind = entry["kind"]
                if arm != "openui":
                    assert entry["line"] == line
                    duplicates = verify_json(entry, row["raw"])
                reason = entry["score"]["reason"] if entry["score"] else "blocked"
                if entry["score"]:
                    assert entry["score"]["passed"] == (reason == "pass")
            if reason == "pass":
                recovered += 1
                possible += int(row["doneMs"] <= 30000)
            cases.append(
                [
                    f"[{row['id']}](../../results/comparison/six/qwen.jsonl#L{line})",
                    title,
                    CLASSES[kind],
                    duplicates,
                    f"{row['doneMs'] / 1000:.3f}",
                    RESULT[reason],
                ]
            )
        final = len(accepted) + recovered
        if arm in check["counts"]:
            assert final == check["counts"][arm]["expanded"]
        totals.append(
            [
                title,
                len(excluded),
                len(accepted),
                recovered,
                final,
                f"{timed}~{timed + possible}" if possible else timed,
            ]
        )
    assert not observed and len(cases) == 27
    return (
        "\n\n".join(
            [
                "# 실행 전 검사에서 빠진 답 27개",
                "[읽는 법](README.md) · [원래 표](../six/TABLES.md) · [계산 코드](tables.py)",
                "## 한 번씩 생성한 48개 문항",
                "각 행의 분모는 48이다. 마지막 열은 새로 통과한 답의 조작 시각이 생성 종료보다 빠를 수 없다는 조건만 적용했다. 원래 시간 기록을 유지한다.",
                table(
                    "형식|실행 전 거절|기존 통과|추가 통과|사후 최종|사후 30초 가능 범위",
                    totals,
                ),
                "## 원문과 추가 판정",
                "문항 링크는 해당 응답으로 연결된다. 분류는 확인한 차이 중 하나다. 중복 키는 같은 JSON 객체 안에 반복된 속성명이다. 생성 시간은 원래 시계로 잰 초 단위다. 초기값 오류에는 유한한 수치가 표시되지 않은 경우도 포함한다.",
                table("문항|형식|분류|중복 키|생성 시간|추가 판정", cases),
            ]
        )
        + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if not __debug__:
        parser.error("Enable assertions")
    result = make()
    if args.check:
        assert result == (HERE / "TABLES.md").read_text()
        print("All 27 exclusions accounted for without changing the timing records.")
    else:
        print(result, end="")
