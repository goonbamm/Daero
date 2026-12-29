"""Finite study of compositional Korean voice forms, not open-ended generation."""

import itertools
import json
import random
import re
from pathlib import Path

FIELDS = ["점수", "금액", "시간", "무게"]
OPS = ["sum", "mean", "high"]
TESTS = ["none", "ge", "gt"]
LEVELS = [0, 10, 20]
SLOTS = ["field", "group", "op", "test", "limit"]
SIZES = [4, 2, 3, 3, 3]


def unseen(group, op, test):
    return (group and op == "high" and test != "none") or (
        not group and op == "mean" and test == "gt"
    )


def say(key, style):
    field, group, op, test, limit = key
    qty = field + ("를" if field in ["점수", "무게"] else "을")
    value = {0: "", 10: "십", 20: "이십"}[limit]
    metric = {"sum": "합계", "mean": "평균", "high": "최댓값"}[op]
    what = metric + ("를" if op == "sum" else "을")
    action = {"sum": "더해 줘", "mean": "평균을 내 줘", "high": "가장 큰 값을 찾아 줘"}[
        op
    ]
    cond = {"ge": value + " 이상인 ", "gt": value + " 초과인 ", "none": ""}[test]
    phrase = {"ge": value + " 이상만 ", "gt": value + " 초과만 ", "none": ""}[test]
    longer = {"ge": value + " 이상인 값만 ", "gt": value + "을 넘는 값만 ", "none": ""}[
        test
    ]
    scope = "팀별로 " if group else ""
    unit = "팀별 " if group else ""
    forms = [
        f"{scope}{qty} 기록하고 {cond}기록의 {what} 보여 줘.",
        f"{qty} 적을 때마다 {phrase}{scope}{action}.",
        f"{scope}{field} 기록장을 만들어 줘. {longer}골라서 {what} 구해 줘."
        if test != "none"
        else f"{scope}{field} 기록장을 만들어 줘. {what} 구해 줘.",
        f"{qty} 입력하면 {phrase}{unit}{what} 계산해 줘.",
        f"{unit}{field} 기록에서 {cond}항목의 {what} 알고 싶어.",
        f"{qty} 계속 모을 거야. {phrase}{scope}{what} 알려 줄래?",
    ]
    return forms[style]


def build():
    rand = random.Random(42190)
    groups = list(
        itertools.product(
            FIELDS,
            (False, True),
            OPS,
            (("none", 0), ("ge", 10), ("gt", 10), ("ge", 20), ("gt", 20)),
        )
    )
    rand.shuffle(groups)
    rows = []

    def add(split, key, text, voice):
        n = sum(x["split"] == split for x in rows)
        rows.append(
            {
                "id": split + f"{n:03}",
                "split": split,
                "seed": 911000 + len(rows),
                "voice": voice,
                "text": text,
                "target": list(key) if key else None,
            }
        )

    new, seen = [], []
    for field, group, op, (test, bound) in groups:
        k = field, group, op, test, bound
        (new if unseen(group, op, test) else seen).append(k)
    for key in seen:
        voices = rand.sample(["F1", "M1", "F2", "M2", "F3", "M3"], 4)
        for i, voice in enumerate(voices):
            add("train", key, say(key, i), voice)
    for i, key in enumerate(seen[::3]):
        add("dev", key, say(key, 4), ["F4", "M4"][i % 2])
    # Match each unseen structure with a familiar one changing only reducer.
    for i, key in enumerate(new):
        field, group, op, test, limit = key
        alt = (
            field,
            group,
            "sum" if i % 2 == 0 else ("mean" if group else "high"),
            test,
            limit,
        )
        assert alt in seen
        for split, k in [("novel", key), ("familiar", alt)]:
            add(split, k, say(k, 5), ["M5", "F5"][(i // 2) % 2])
    norms = [re.sub(r"[\s.?!]", "", r["text"]) for r in rows]
    assert len(set(norms)) == len(norms)
    assert len(new) == 24 and len(seen) == 96
    return rows


def read(path):
    return [json.loads(l) for l in Path(path).read_text().splitlines() if l]


if __name__ == "__main__":
    for row in build():
        print(json.dumps(row, ensure_ascii=False, separators=(",", ":")))
