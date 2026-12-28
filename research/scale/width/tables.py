"""Render a compact account of training, new request outcomes and CPU costs."""

import argparse
import gzip
import json
from pathlib import Path

import study as s
import summarize
import timing

from markdown_table import table  # isort: skip

NAMES = {
    "228k": "228K",
    "2m": "2M",
    "10m": "10M",
    "published": "공개 Flow",
    "natural403": "표현 보강 403",
}
NONE = "—"


def count(entry):
    return str(entry["counts"]["pass"]) + "/64" if entry else NONE


def overview(stats):
    def row(name):
        net = stats["training"].get(name)
        exact = net["structuralExact"] if net else None
        width, heads, n = s.ARMS[name]
        return [
            NAMES[name],
            f"{n:,}",
            f"{width} / {heads}",
            f"{net['seconds'] / 60:.2f}분" if net else NONE,
            f"{exact:,}/4,096" if net else NONE,
            count(stats["models"][name]),
        ]

    return table(
        "모델|파라미터|폭 / 헤드|CPU 학습|구조 일치|새 요청 통과", map(row, s.ARMS)
    )


def parts_by_name(folder, model):
    data = json.loads(
        gzip.decompress((folder / "predictions" / (model + ".json.gz")).read_bytes())
    )
    goals = s.read(s.TASKS)
    all_rows = []
    for row, g in zip(data["rows"], goals, strict=True):
        assert row["id"] == g["id"]
        if row["prediction"] is None:
            assert row["result"] == "declined"
            continue
        nodes = row["prediction"]["nodes"]
        metric = next(
            (n for n in nodes if n["op"] in ("sum", "mean", "min", "max", "count")),
            None,
        )
        got = [
            nodes[0].get("unit"),
            metric["op"] if metric else None,
            metric.get("scope") if metric else None,
        ]
        assert got == row["got"]
        all_rows.append(
            [v == g[k] for k, v in zip(("unit", "op", "scope"), got, strict=True)]
        )
    return [
        NAMES[model],
        len(all_rows),
        *(sum(r[i] for r in all_rows) for i in range(3)),
        sum(all(r) for r in all_rows),
        data["counts"]["pass"],
    ]


def render(folder):
    stats = summarize.summarize(folder)
    assert stats == s.read(folder / "summary.json")
    available = {m: v for m, v in stats["models"].items() if v}
    sections = [
        "# Flow · 모델 크기별 학습과 동작 결과",
        "[해석](README.md) · [고정 조건](PROTOCOL.ko.md) · [64문항](goals.json) · [문항별 진단](CASES.md) · [원자료 요약](summary.json) · [재현](REPRODUCE.md)",
        "## 같은 30만 행, 시드 403",
        overview(stats),
        "가중치 수 외에 폭과 헤드가 달라진다. 학습 시간은 한 스레드에서 실제로 경과한 학습 구간이며 검증과 내보내기 시간은 제외한다. 구조 일치는 FP32 검증에서 16개 자리와 여덟 종류의 출력 중 정답이 지정된 값이 모두 맞은 행의 수다. 새 요청은 텐서별 int8 역양자화 후의 직접 예측이다. —는 미측정이다.",
        "## 새 요청의 동작",
        "각 행에서 합계는 64다. 최종 통과에는 의도 일치와 여덟 번 추가하는 동안 두 시점의 결과 일치를 요구한다. 참고용 두 행은 학습 방법이 다르다.",
        table(
            "모델|통과|의도 오류|실행 오류|거절",
            (
                [
                    NAMES[m],
                    *(
                        v["counts"][k]
                        for k in ("pass", "intent", "execution", "declined")
                    ),
                ]
                for m, v in available.items()
            ),
        ),
        "## 의도를 구성하는 세 요소",
        "거절까지 포함한 같은 64문항에서 센 개수다. 항목은 첫 노드의 단위, 집계와 범위는 첫 집계 노드에서 읽었다. 세 값이 맞아도 행동이나 실제 수치가 다르면 마지막 열에서 실패한다.",
        table(
            "모델|직접 예측|항목 일치|집계 일치|범위 일치|세 가지 모두|동작까지 통과",
            (parts_by_name(folder, m) for m in available),
        ),
        "## 어떤 문항이 바뀌었나",
        "같은 요청에 대한 두 직접 예측을 비교했다. [문항 번호](summary.json)는 각 쌍의 gained, lost, both에서 볼 수 있다. 여러 모델에 쓴 같은 질문을 독립 사례로 다시 세지 않는다.",
        table(
            "이전 → 비교|비교만|이전만|둘 다 성공|둘 다 실패|차이",
            (
                [
                    NAMES[p["before"]] + " → " + NAMES[p["after"]],
                    len(p["gained"]),
                    len(p["lost"]),
                    len(p["both"]),
                    p["neither"],
                    f"{len(p['gained']) - len(p['lost']):+d}",
                ]
                for p in stats["comparisons"]
            ),
        ),
        "## 유형별 통과",
    ]
    labels = {
        "scope": {"all": "전체", "group": "이름별"},
        "op": {"sum": "합계", "mean": "평균", "min": "최소", "max": "최대"},
        "unit": {v: v for a in s.UNITS.values() for v in a},
    }
    rows = []
    for field, names in labels.items():
        for key, caption in names.items():
            outcomes = [v["groups"][field][key] for v in available.values()]
            n = 64 // len(names)
            assert all(sum(x.values()) == n for x in outcomes)
            rows.append([caption + " (" + str(n) + ")", *(x["pass"] for x in outcomes)])
    sections.append(
        table("유형 (문항 수)|" + "|".join(NAMES[m] for m in available), rows)
    )
    sections.extend(
        [
            "## 공개 개발 문항",
            "학습 전에 공개된 40문장을 참고용으로 재검사했다. 대조쌍은 두 질문을 모두 통과한 경우만 센다.",
            table(
                "모델|가중치|일상 표현 의미 /32|일상 표현 동작 /32|대조 /8|쌍 /4",
                (
                    [
                        NAMES[m],
                        "FP32" if mode == "float" else "int8 복원",
                        *(r[k] for k in ("semantic", "replay", "contrast", "paired")),
                    ]
                    for m, x in stats["training"].items()
                    for mode, r in x["development"].items()
                ),
            ),
        ]
    )
    if (folder / "timing.json").exists():
        clock = s.read(folder / "timing.json")
        config = timing.context(folder)
        assert config == clock["config"]
        latency = timing.describe(config["models"], clock["wallNsByRound"])
        assert latency == clock["summary"]
        sections.extend(
            [
                "## CPU 순전파",
                "입력 길이당 합성 텐서 1건의 모델 호출을 120번 측정한 중앙값과 p95이며 단위는 ms다. 앱 생성과 사용자 조작을 포함하지 않는다. [측정 설계](FORWARD.ko.md) · [나노초 원자료](timing.json)",
                table(
                    "모델|"
                    + "|".join(
                        f"길이 {n} · {k}"
                        for n in timing.LENGTHS
                        for k in ("p50", "p95")
                    ),
                    (
                        [
                            NAMES[m],
                            *(
                                f"{v[str(n)][k + 'Ms']:.3f}"
                                for n in timing.LENGTHS
                                for k in ("p50", "p95")
                            ),
                        ]
                        for m, v in latency.items()
                    ),
                ),
            ]
        )
    return "\n\n".join(sections) + "\n", overview(stats)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=s.HERE)
    p.add_argument("--check", action="store_true")
    p.add_argument("--brief", action="store_true")
    a = p.parse_args()
    full, brief = render(a.folder)
    if a.check:
        assert full == (a.folder / "TABLES.md").read_text()
        assert brief in (a.folder / "README.md").read_text()
        print("Verified the CPU results, component counts and paired comparisons.")
    elif a.brief:
        print(brief)
    else:
        print(full, end="")
