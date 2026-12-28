"""Trace original Flow responses without changing the model, cutoff or answers.

Uses the frozen JS selector with its original CPU logits, no PyTorch required.
The first mismatched field among emitted answers is a descriptive breakdown.
"""

import argparse
import gzip
import json
import subprocess
from collections import Counter
from pathlib import Path

import study as s
import summarize
from tables import NAMES

from markdown_table import table  # isort: skip

OPS = {"sum": "합계", "mean": "평균", "min": "최소", "max": "최대", "count": "건수"}
SCOPE = {"all": "전체", "group": "이름별"}
DECLINES = {"input": "입력", "reject": "거절", "uncertain": "확신", "graph": "구조"}
INTENT = ("첫 칸", "항목", "집계", "범위", "행동")
CATEGORIES = [*DECLINES.values(), *INTENT, "동작", "통과"]


def label(row, trace, goal):
    """Assign one ordered, non-overlapping reason. Never re-score a row."""
    assert row["id"] == trace["id"] == goal["id"]
    if row["result"] == "declined":
        assert row["prediction"] is None
        return DECLINES[trace["step"]]
    assert trace["step"] == "emitted"
    nodes = row["prediction"]["nodes"]
    assert trace["action"] == nodes[15]["op"]
    if row["result"] == "intent":
        if nodes[0]["op"] != "input":
            return INTENT[0]
        for i, item in enumerate(("unit", "op", "scope")):
            if row["got"][i] != goal[item]:
                return INTENT[i + 1]
        assert nodes[15]["op"] not in ("append", "insert") or (
            nodes[15]["op"] == "insert"
            and sum(t["op"] == "key" for t in nodes) != int(goal["scope"] == "group")
        )
        return INTENT[-1]
    assert row["got"] == [goal[k] for k in ("unit", "op", "scope")]
    assert row["result"] in ("pass", "execution")
    return "통과" if row["result"] == "pass" else "동작"


def read(folder):
    current = summarize.summarize(folder)
    assert current == s.read(folder / "summary.json")
    names = [m for m, v in current["models"].items() if v]
    run = subprocess.run(
        [
            "node",
            "--import",
            (s.SCALE / "replay.mjs").as_uri(),
            s.HERE / "actions.mjs",
            folder,
            *names,
        ],
        check=True,
        stdout=subprocess.PIPE,
    )
    traces = json.loads(run.stdout)
    goals = s.read(s.TASKS)
    result = {}
    for name, log in zip(names, traces, strict=True):
        data = json.loads(
            gzip.decompress((folder / "predictions" / (name + ".json.gz")).read_bytes())
        )
        assert name == log["name"] and log["logits"] == data["logits"]
        rows = []
        for r, t, g in zip(data["rows"], log["rows"], goals, strict=True):
            rows.append({"reason": label(r, t, g), "result": r, "trace": t})
        c = Counter(x["reason"] for x in rows)
        assert len(rows) == 64 == sum(c[k] for k in CATEGORIES)
        assert data["counts"] == {
            "declined": sum(c[v] for v in DECLINES.values()),
            "intent": sum(c[k] for k in INTENT),
            "execution": c["동작"],
            "pass": c["통과"],
        }
        result[name] = (rows, c)
    return goals, result


def request(g):
    return " · ".join((g["unit"], OPS[g["op"]], SCOPE[g["scope"]]))


def case(folder, key, model):
    goals, data = read(folder)
    ix = next(i for i, g in enumerate(goals) if g["id"] == key)
    goal = goals[ix]
    print(key, goal["text"])
    print(request(goal), "→", summarize.expected(goal))
    if model and model not in data:
        raise ValueError("No archived answers for that model")
    for name, (rows, _) in data.items():
        if model and model != name:
            continue
        item = rows[ix]
        trace = item["trace"]
        row = item["result"]
        print("\n", NAMES[name], "·", item["reason"], "·", row["result"])
        if "action" in trace:
            print(
                "마지막 행동", trace["action"], "· 점수", f"{trace['confidence']:.5f}"
            )
        if row["prediction"]:
            print("첫 항목과 집계", row["got"], "· 측정값", row.get("readings", []))
            print(row["prediction"]["source"])


def render(folder):
    goals, data = read(folder)
    sections = [
        "# 기록 앱 요청 64개에서 어느 단계가 막혔나",
        "[결과와 한계](README.md) · [모델별 합계](TABLES.md) · [원문과 정답](goals.json) · [모든 예측](predictions) · [선택기 입력](logits) · [재현](REPRODUCE.md)",
        "**사후 진단이다.** 처음 저장한 응답과 점수를 기준으로 한 문항을 한 칸에만 분류했다. 원래 선택기를 같은 점수로 다시 실행했다. 새 학습, 판정 변경, 대체 앱 생성은 하지 않았다. 같은 문장이라도 한 곳 이상 잘못됐을 수 있다.",
        "## 거절할 때까지",
        "입력은 모델 점수를 읽기 전에 중단한 경우다. 거절은 마지막 행동 중 `reject`가 가장 높았던 경우다. 확신은 나머지에서 마지막 행동의 확률이 0.65 미만이었던 경우다. 구조는 이를 통과한 뒤에도 노드 구성 또는 컴파일에 성공하지 못한 경우다. 마지막 열은 앱을 출력한 수이며, 통과하지 못한 앱도 센다.",
        table(
            "모델|입력|거절|확신|구조|거절 합계|앱 출력",
            (
                [
                    NAMES[name],
                    *(c[v] for v in DECLINES.values()),
                    sum(c[v] for v in DECLINES.values()),
                    64 - sum(c[v] for v in DECLINES.values()),
                ]
                for name, (_, c) in data.items()
            ),
        ),
        "## 앱이 나온 뒤",
        "왼쪽부터 처음 맞지 않은 항목을 표시한다. 첫 칸은 첫 노드가 숫자 입력이 아닌 경우, 항목은 요청한 단위를 틀린 경우다. 집계에는 집계가 없는 경우도 포함한다. 범위는 전체와 이름별 구분이다. 행동은 추가 방식이나 이름 입력 수가 맞지 않는 경우다. 동작은 이 조건을 통과한 뒤 실제로 기록을 추가하거나 결과를 확인하는 중에 실패한 경우다.",
        table(
            "모델|" + "|".join((*INTENT, "동작", "통과")),
            (
                [NAMES[name], *(c[k] for k in (*INTENT, "동작", "통과"))]
                for name, (_, c) in data.items()
            ),
        ),
        "## 같은 요청에 대한 판정",
        "표에서 번호를 누르면 정답과 원문을 볼 수 있다. 예를 들어 저장소에서 아래 명령을 실행하면 한 문항에 대해 모델별 행동 점수, 실제 프로그램과 관측값을 확인할 수 있다. 마지막 행동의 확률은 앱 전체가 정답일 확률로 해석할 수 없다.",
        "```bash\npython3 research/scale/width/cases.py --case E31\n```",
    ]
    lines = s.TASKS.read_text().splitlines()

    def row(i, g):
        key = g["id"]
        pos = lines.index(f'    "id": "{key}",') + 1
        assert key in lines[pos - 1] and g["text"] in lines[pos + 3]
        return [
            f"[{key}](goals.json#L{pos}-L{pos + 4}) · {request(g)}",
            *(r[i]["reason"] for r, c in data.values()),
        ]

    for k, header in s.UNITS.items():
        sections.extend(
            [
                "### 작성자 " + k + " · " + " / ".join(header),
                table(
                    "문항과 요청한 결과|" + "|".join(NAMES[n] for n in data),
                    (row(i, g) for i, g in enumerate(goals) if g["id"].startswith(k)),
                ),
            ]
        )
    return "\n\n".join(sections) + "\n"


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=s.HERE)
    group = p.add_mutually_exclusive_group()
    group.add_argument("--check", action="store_true")
    group.add_argument("--case", choices=[g["id"] for g in s.read(s.TASKS)])
    p.add_argument("--model", choices=s.MODELS)
    args = p.parse_args()
    if not __debug__ or args.model and not args.case:
        p.error("Enable assertions. --model is only valid with --case.")
    if args.case:
        case(args.folder, args.case, args.model)
    elif args.check:
        assert render(args.folder) == (args.folder / "CASES.md").read_text()
        print(
            "All stored logits match their original hashes, decoded programs and case labels."
        )
    else:
        print(render(args.folder), end="")
