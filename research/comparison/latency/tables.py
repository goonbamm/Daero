"""Bound first-edit times using original receipts, even after a label replay."""

import argparse
import hashlib
import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path
from statistics import median

HERE = Path(__file__).resolve().parent
ARCHIVES = HERE.parents[1] / "results/comparison"
sys.path.insert(0, str(HERE.parent / "six"))

from markdown_table import table

D, O = "genlet", "openui"
NAMES = {
    D: "Daero program",
    O: "OpenUI Lang",
    "jsonRender": "json-render",
    "a2ui": "A2UI · Lit",
    "outline": "Daero outline",
    "compact": "Daero compact",
}


@dataclass(frozen=True)
class Receipt:
    line: int
    done: float
    edit: float
    admitted_later: bool

    def lower(self):
        return self.done if self.admitted_later else self.edit


def receipt(r, line, added):
    """All times in recorded ms. A failed first trial cannot win on speed."""
    d, a, c = r["doneMs"], r["actionMs"], r["checkedMs"]
    assert r["finish"] == "stop" and 0 < r["firstMs"] <= d <= c < math.inf
    ok = r["score"]["passed"]
    assert ok == (r["score"]["reason"] == "pass")
    if a is not None:
        assert d <= a <= c
    if ok:
        assert a is not None
    if added:
        assert r["arm"] == O and r["score"]["reason"] == "gate" and a is None
    return Receipt(line, d, a if ok else math.inf, added)


def load(folder, file, size):
    src = ARCHIVES / folder
    raw = (src / f"{file}.jsonl").read_bytes()
    info = json.loads((src / f"{file}.json").read_bytes())
    check = json.loads((src / "labels.json").read_bytes())
    assert hashlib.sha256(raw).hexdigest() == info["source"] == check["source"]
    head, *events, end = map(json.loads, raw.splitlines())
    assert head["event"] == "header" and head["lock"] == info["lock"]
    assert head["renderer"]["environment"]["bundle"] == check["bundle"]
    arms = head["renderer"]["warmed"]
    assert arms[:2] == [D, O] and len(set(arms)) == len(arms)
    assert end["event"] == "end" and end["complete"]
    assert size * len(arms) == end["planned"] == len(events) / 2
    labels = check["openui"]
    assert labels["timedPassesMeasuredForNewAdmissions"] is False
    extra = set(labels["additionalPasses"])
    assert len(extra) == labels["newlyAdmitted"]
    goals = json.loads((HERE.parent / folder / "goals.json").read_bytes())
    rows = {g["id"]: {} for g in goals}
    assert len(rows) == size
    for line, (start, r) in enumerate(zip(events[::2], events[1::2], strict=True)):
        gid, a = r["id"], r["arm"]
        assert start["event"] == "begin" and r["event"] == "trial"
        assert (start["id"], start["arm"]) == (gid, a)
        assert a not in rows[gid] and a in arms
        rows[gid][a] = receipt(r, 3 + 2 * line, a == O and gid in extra)
    assert all(row.keys() == set(arms) for row in rows.values())
    assert extra == {gid for gid in rows if rows[gid][O].admitted_later}
    for arm in arms:
        total = sum(math.isfinite(row[arm].edit) for row in rows.values())
        assert total == check["bounds"][arm]["final"]
        if arm == O:
            assert total + len(extra) == labels["finalWithQuotedLabels"]
    return rows, arms


def pairs(rows):
    """T_OpenUI - T_Daero on requests where both eventually pass the label replay."""
    common = [
        (r[D].edit, r[O])
        for r in rows.values()
        if math.isfinite(r[D].edit) and math.isfinite(r[O].lower())
    ]
    ranges = [(o.lower() - d, o.edit - d) for d, o in common]
    return [
        (sum(x > 0 for x in values), median(values))
        for values in zip(*ranges, strict=True)
    ]


def before(rows, a, b):
    """Strict lead, and possible lead allowing later admissions on the left."""
    return (
        sum(row[a].edit < row[b].done for row in rows.values()),
        sum(row[a].lower() < row[b].done for row in rows.values()),
    )


def coverage(rows, arm, k):
    assert 1 <= k <= len(rows)
    group = [r[arm] for r in rows.values()]
    return (
        sorted(t.lower() for t in group)[k - 1],
        sorted(t.edit for t in group)[k - 1],
    )


def seconds(x):
    return "—" if not math.isfinite(x) else f"{x / 1000:.3f}"


def span(low, high):
    return str(low) if low == high else f"{low}–{high}"


def report(folder, file, size):
    rows, arms = load(folder, file, size)
    outputs = []
    leads = []
    for b in arms[1:]:
        left = before(rows, D, b)
        right = before(rows, b, D)
        neither = size - left[0] - right[0]
        assert neither >= 0
        leads.append([NAMES[b], left[0], right[0], neither, span(*right)])
    outputs.append(
        table(
            "상대|program 먼저|상대 먼저|어느 쪽도 충족 안 함|명칭 완화 후 상대 먼저",
            leads,
        )
    )
    k, m = size // 2, size * 3 // 4
    outputs.append(
        table(
            f"형식|최종 통과|{k}개 성공까지 (초)|{m}개 성공까지 (초)",
            (
                [
                    NAMES[a],
                    sum(math.isfinite(r[a].lower()) for r in rows.values()),
                    *(span(*map(seconds, coverage(rows, a, n))) for n in (k, m)),
                ]
                for a in arms
            ),
        )
    )
    groups = [("전체", rows)]
    for who in sorted({x[0] for x in rows}):
        groups.append((f"작성자 {who}", {x: r for x, r in rows.items() if x[0] == who}))
    for first in (D, O):
        groups.append(
            (
                NAMES[first] + " 선실행",
                {
                    x: r
                    for x, r in rows.items()
                    if min((D, O), key=lambda a: r[a].line) == first
                },
            )
        )
    details = []
    for name, group in groups:
        low, high = pairs(group)
        shared = sum(
            math.isfinite(r[D].edit) and math.isfinite(r[O].lower())
            for r in group.values()
        )
        details.append(
            [
                name,
                len(group),
                span(*before(group, D, O)),
                span(*before(group, O, D)),
                shared,
                span(low[0], high[0]),
                span(seconds(low[1]), seconds(high[1])),
            ]
        )
    outputs.append(
        table(
            "구분|문항|program 먼저|OpenUI 먼저|공통 통과|공통 중 program이 빠름|차이 중앙값 (초)",
            details,
        )
    )
    receipts = []
    for gid, row in sorted(rows.items()):
        d, o = row[D], row[O]
        lo, hi = sorted([d.line, o.line])
        link = f"[{gid}](../../results/comparison/{folder}/{file}.jsonl#L{lo}-L{hi})"
        receipts.append(
            [
                link,
                seconds(d.done),
                seconds(d.edit),
                seconds(o.done),
                "미측정" if o.admitted_later else seconds(o.edit),
                "program"
                if d.edit < o.done
                else "OpenUI"
                if o.edit < d.done
                else "OpenUI 가능"
                if o.lower() < d.done
                else "—",
            ]
        )
    outputs.append(
        table(
            "요청|program 생성|program 조작|OpenUI 생성|OpenUI 조작|상대 생성보다 먼저",
            receipts,
        )
    )
    return "\n\n".join(outputs)


def render():
    return (
        "\n\n".join(
            [
                "# 생성 종료와 첫 정답 조작",
                "[표 읽는 법과 한계](README.md) · [원래 두 입력 결과](../six/TABLES.md) · [원래 세 입력 결과](../transfer/TABLES.md)",
                "첫 표는 한쪽의 정답 조작이 같은 요청에 대한 상대의 생성 완료보다 빨랐는지 센다. 처음 세 열은 원래 판정이다. 마지막 열과 이후 표에서는 OpenUI 명칭 재검사로 추가 통과한 답도 포함한다. 시간은 초 단위다. 구간은 관측하지 못한 조작 시간의 가능한 범위에 따른 것이다. —는 해당 기준 미달이다. 공통 통과의 차이는 OpenUI 조작 시간에서 program 조작 시간을 뺀 값이다.",
                "## 입력 두 개 · 48문항",
                report("six", "qwen", 48),
                "## 입력 세 개 · 24문항",
                report("transfer", "three", 24),
            ]
        )
        + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    a = parser.parse_args()
    if not __debug__:
        parser.error("Enable Python assertions")
    result = render()
    if a.check:
        assert result == (HERE / "TABLES.md").read_text()
        print("Checked 336 generation times and all first-edit bounds.")
    else:
        print(result, end="")
