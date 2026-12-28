"""Rebuild the equation audit with one row per recorded format."""

import argparse
import sys

from check import HERE, NAMES, STUDIES, data, read

sys.path.insert(0, str(HERE.parent / "six"))
from markdown_table import table

ISSUES = {
    "labels": "명칭",
    "inputs": "입력명",
    "output": "결과명",
    "initial": "초기값",
    "order": "순서",
}


def render(studies):
    parts = [
        "# 수식 일치와 실제 앱 통과",
        "[설명과 한계](README.md) · [모든 계산식](expressions.json) · [검사 코드](check.py)",
        "실행한 원문에 대해서만 표시 식을 추출했다. 처음 문법 검사에서 제외된 답은 식을 확인할 수 없는 건으로 남긴다. 맨 오른쪽은 별도 재실행에서 명칭의 특수문자를 허용해 추가 확인한 건수다. 앞의 열에 더하지 않았다.",
    ]
    misses = []
    for key, rows in studies.items():
        stream, n, _ = STUDIES[key]
        total = 48 if n == 2 else 24
        fields = []
        for arm, name in NAMES.items():
            group = [r for r in rows if r["arm"] == arm]
            if not group:
                continue
            main = [r for r in group if not r["supplement"]]
            same = [r for r in main if r["equivalent"]]
            passed = sum(r["original"] == "pass" for r in main)
            fields.append(
                [
                    name,
                    total,
                    len(main),
                    total - len(main),
                    len(same),
                    passed,
                    len(same) - passed,
                    len(group) - len(main),
                ]
            )
            for r in same:
                if r["original"] == "pass":
                    continue
                url = f"../../results/comparison/{key}/{stream}.jsonl#L{r['line']}"
                misses.append(
                    [
                        f"[{r['id']}]({url})",
                        name,
                        ISSUES[r["original"]],
                        "`" + r["reference"] + "`",
                        "`" + r["expression"] + "`",
                    ]
                )
        parts.extend(
            [
                "## 입력 " + str(n) + "개",
                table(
                    "형식|전체|원래 실행|미확인|식 일치|앱 통과|식만 일치|추가 식 일치",
                    fields,
                ),
            ]
        )
    assert len(misses) == 22
    parts.extend(
        [
            "## 수식은 맞았으나 앱이 실패한 22건",
            "변수 순서는 실제 화면의 입력 순서다. 원문에서 공백을 제거하고 입력 참조를 순서대로 a, b, c로 표시했다. 수식 일치는 두 식 모두 정의된 범위에서만 의미가 있다.",
            table("원문|형식|첫 실패|기준 수식|복원한 수식", misses),
        ]
    )
    return "\n\n".join(parts) + "\n"


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    a = p.parse_args()
    stats = data()
    report = render(stats)
    if a.check:
        if not __debug__:
            p.error("Enable assertions")
        assert read(HERE / "expressions.json") == stats
        assert (HERE / "TABLES.md").read_text() == report
        print("Verified 305 formulas, 3,138 readings, and 22 formula-only successes.")
    else:
        print(report, end="")
