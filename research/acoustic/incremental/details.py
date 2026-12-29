"""Independent numerical checks plus a human-readable inspection table for the frozen test."""

import argparse
import gzip
import json
import math
from collections import Counter
from pathlib import Path
from statistics import median

from audit import novel
from common import DATA, keys, read

MODES = ("staged", "direct", "text", "lexical", "joint")
KEYED = ("staged", "direct", "lexical", "joint")
REDUCTION = {"sum": "합계", "mean": "평균", "high": "최댓값"}
TEST = {"none": "", "ge": "≥", "gt": ">"}


def display(target):
    if target is None:
        return "보류"
    f, g, o, c, v = target
    return (
        ("팀별 " if g else "")
        + f
        + (TEST[c] + str(v) if v else "")
        + " "
        + REDUCTION[o]
    )


def outcome(row):
    if row["pass"]:
        return "통과" if row["app"] else "보류"
    return "오답" if row["app"] else "미출력"


def stats(rows):
    return {
        "n": len(rows),
        **{
            field: sum(bool(v[field]) for v in rows)
            for field in (
                "pass",
                "app",
                "early",
                "clean",
                "wrong",
                "wrongCue",
                "partialInput",
            )
        },
    }


def check(keyed, row, t, trial):
    events = keyed["events"]
    end = events[-1]
    guess = end["prediction"]
    assert row["pass"] == (guess == t)
    assert row["app"] == (guess is not None)
    assert row["wrong"] == any(
        e["prediction"] is not None and e["prediction"] != t for e in events[:-1]
    )
    assert abs(end["ready"] - trial["stop"] - row["stopMs"]) < 0.0011
    assert abs(end["ready"] - trial["duration"] - row["endMs"]) < 0.0011
    begin = None
    for event in events:
        if t is None or event["prediction"] != t:
            begin = None
        elif begin is None:
            begin = event["ready"]
    assert row["early"] == (begin is not None and begin < trial["duration"])
    if begin is not None:
        assert abs(row["lead"] - (trial["duration"] - begin)) < 0.0011
    return guess


def compute(manifest, folder, *, calibration=None):
    second = calibration is not None
    artifacts = json.loads((folder / "environment.json").read_text())["artifacts"]
    agreement = "incremental/agreement/policy.json" in artifacts
    modes = ("staged", "previous", *MODES[1:]) if second else MODES
    keyed = (*KEYED, "previous") if second else KEYED
    goals = read(manifest)
    by_id = {r["id"]: r for r in goals}
    summary = json.loads((folder / "summary.json").read_text())
    cases = read(folder / "cases.jsonl")
    by_case = {(r["id"], r["mode"]): r for r in cases}
    assert len(set(by_case)) == len(goals) * (len(modes) + 1) == len(cases)
    truth = {k: v["target"] for k, v in by_id.items()}
    positives = [k for k in truth if truth[k]]
    outside = [k for k in truth if not truth[k]]
    paired = {}
    for m in modes[1:]:
        a, b = 0, 0
        faster = 0
        delta = []
        for k in positives:
            p = by_case[k, "staged"]
            r = by_case[k, m]
            a += int(p["pass"] and not r["pass"])
            b += int(r["pass"] and not p["pass"])
            faster += int(p["work"] < r["work"])
            delta.append(r["work"] - p["work"])
        n = a + b
        p_value = min(1, 2 * sum(math.comb(n, i) for i in range(min(a, b) + 1)) / 2**n)
        ref = summary["paired"][m]
        assert ref["wins"] == a and ref["losses"] == b
        assert math.isclose(p_value, ref["pTwoSided"], abs_tol=1e-14, rel_tol=1e-8)
        paired[m] = {
            "n": len(positives),
            "faster": faster,
            "medianWorkSavedMs": round(median(delta), 3),
            "wins": a,
            "losses": b,
            "signTest": p_value,
        }
    groups = {"unseenCombination": [k for k in positives if novel(truth[k])]}
    # Exploratory for the first trial, predeclared for the second one.
    # All 120 tuples existed in older public evaluations.
    seen = set(keys()) | {
        tuple(r["target"])
        for r in read(calibration or DATA / "dev.jsonl")
        if r["target"]
    }
    groups["notInFitOrDev"] = [k for k in positives if tuple(truth[k]) not in seen]
    assert len(groups["notInFitOrDev"]) == (0 if agreement else 24 if second else 11)
    for i in ("a", "b", "c"):
        groups["author-" + i] = [k for k in positives if k[-4] == i]
    for f in ("F5", "M5"):
        groups[f] = [k for k in positives if by_id[k]["voice"] == f]
    for j, choices in enumerate(
        [
            ("점수", "시간", "무게", "금액"),
            (True, False),
            ("high", "mean", "sum"),
            ("none", "ge", "gt"),
        ]
    ):
        for v in choices:
            groups[str(v)] = [k for k in positives if truth[k][j] == v]
    groups["outside"] = outside
    groups["near"] = [k for k in outside if by_id[k]["split"] == "near"]
    groups["far"] = [k for k in outside if by_id[k]["split"] == "far"]
    groups["positive"] = positives
    cohorts = {
        name: {m: stats([by_case[k, m] for k in ids]) for m in modes}
        for name, ids in groups.items()
    }
    for name in ("positive", "outside", "near", "far", "unseenCombination"):
        back = summary["categories"]["novel" if name == "unseenCombination" else name]
        for m in modes:
            for field, v in cohorts[name][m].items():
                assert back[m][field] == v
    for mode in modes:
        values = [by_case[k, mode] for k in positives]
        reference = summary["categories"]["positive"][mode]
        assert (
            abs(
                reference["rtf"]
                - sum(x["work"] for x in values) / sum(x["duration"] for x in values)
            )
            <= 0.00000051
        )
        for k in ("stopMs", "endMs", "maxLag"):
            assert (
                reference[k][1]
                == sorted(x[k] for x in values)[math.ceil(0.95 * len(values)) - 1]
            )
    errors = {m: Counter() for m in keyed}
    outputs = {}
    available = []
    with gzip.open(folder / "runs.jsonl.gz") as src:
        for line in src:
            trial = json.loads(line)
            k = trial["id"]
            runs = {r["mode"]: r for r in trial["runs"]}
            t = truth[k]
            outputs[k] = {}
            for m in keyed:
                pred = check(runs[m], by_case[k, m], t, trial)
                outputs[k][m] = pred
                if not t:
                    continue
                if pred is None:
                    errors[m]["declined"] += 1
                else:
                    errors[m]["emitted"] += 1
                    for f, x, y in zip(
                        ("field", "group", "op", "test", "threshold"),
                        t,
                        pred,
                        strict=True,
                    ):
                        errors[m][f] += int(x != y)
            if t:
                partial = [
                    e
                    for e in runs["staged"]["events"][:-1]
                    if e.get("partial") and e["ready"] < trial["duration"]
                ]
                # Count a complete set of correct input names. A team-only
                # field is a useful start but cannot accept a score yet.
                ready = next(
                    (
                        e["ready"]
                        for e in partial
                        if e["partial"].get("field") == t[0]
                        and bool(e["partial"].get("team")) == t[1]
                    ),
                    None,
                )
                if ready is not None:
                    available.append(ready)
    assert set(outputs) == set(by_id)
    info = {
        "groups": cohorts,
        "paired": paired,
        "inputNames": {
            "n": len(available),
            "medianMs": round(median(available), 2) if available else None,
        },
        "finalMismatch": errors,
    }
    (folder / "details.json").write_text(
        json.dumps(info, indent=2, ensure_ascii=False) + "\n"
    )
    labels = [
        "# 평가 문장별 결과",
        "",
        "원문과 정답은 시험 전 배정한 그대로다. 각 열은 같은 합성 음성을 별도로 처리한 결과다. 기존 텍스트 설계기에는 인식문을 전달했다. 직접 경로는 전사하지 않는다. [전체 수치](summary.json) · [채점 계획](../PROTOCOL.ko.md)",
        "",
        "조기 성공은 말끝 전부터 유지된 실행 정답이다. 중간 오답은 틀린 실행 초안이 한 번이라도 나온 경우다. 입력란이나 단서만 보인 시점은 두 열에서 제외했다. 미지원 요청에 대해서는 기록 앱을 만들지 않을 때 보류로 표시했다. 타 종류 화면의 성공 여부는 판단하지 않았다.",
        "",
    ]
    for title, identifiers in [
        ("이번 훈련과 개발에서 빠진 조합", groups["notInFitOrDev"]),
        (
            "훈련에서 뺐지만 개발에 있던 조합",
            [
                k
                for k in groups["unseenCombination"]
                if k not in groups["notInFitOrDev"]
            ],
        ),
        ("훈련에 있던 조합의 새 문장", [k for k in positives if not novel(truth[k])]),
        ("비슷하지만 다른 기능", groups["near"]),
        ("다른 목적", groups["far"]),
    ]:
        if not identifiers:
            continue
        labels.extend(
            [
                f"## {title} · {len(identifiers)}건",
                "",
                "| ID | 한국어 요청 | 목표 | 새 직접 출력 | 조기 성공 | 중간 오답 | 이전 단계별 직접 | 기존 직접 | 기존 전사 | 동일 자료 문자 모델 | 새 결합 |"
                if second
                else "| ID | 한국어 요청 | 목표 | 단계별 직접 출력 | 조기 성공 | 중간 오답 | 기존 직접 | 기존 전사 | 같은 자료로 학습한 전사 | 결합 |",
                "| " + " | ".join(["---"] * (5 + len(modes))) + " |",
            ]
        )
        for k in identifiers:
            t = truth[k]
            m = by_case[k, "staged"]
            title = display(outputs[k]["staged"])
            if m["pass"]:
                title = "✓ " + title
            prefix = "예" if m["early"] else "아니요"
            line = [
                k,
                by_id[k]["text"].replace("|", "\\|"),
                display(t),
                title,
                prefix if t else "—",
                "있음" if m["wrong"] else "없음",
                *[outcome(by_case[k, mode]) for mode in modes[1:]],
            ]
            labels.append("| " + " | ".join(line) + " |")
        labels.append("")
    if agreement:
        labels = [line.replace("새 결합 |", "기존 결합 |") for line in labels]
    (folder / "CASES.ko.md").write_text("\n".join(labels), encoding="utf-8")
    print(
        "Verified",
        len(by_case),
        "scores and all pairs across",
        len(goals),
        "utterances.",
    )
    print(info["inputNames"], errors["staged"])


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("manifest", type=Path)
    p.add_argument("folder", type=Path)
    p.add_argument(
        "--calibration",
        type=Path,
        help="Follow-up study with an additional frozen reference",
    )
    args = p.parse_args()
    compute(args.manifest, args.folder, calibration=args.calibration)
