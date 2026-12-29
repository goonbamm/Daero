"""Compact all candidate sweeps without hiding negative or redundant rows."""

import argparse
import json
from pathlib import Path

PROBES = ("guard", "paired", "ranking", "pooled", "marked")
SETS = ("dev", "shift", "pairs", "second", "third", "read2", "read3", "long3")
KEYS = ("final", "early40", "wrong", "false")


def tabulate(folder):
    output = []
    baseline = {}
    for name in PROBES:
        scores = json.loads((folder / (name + ".json")).read_text())
        card = json.loads((folder / (name + "-history.json")).read_text())
        assert scores["checkpoint"] == card["sha256"]
        assert len(scores["trials"]) == 12
        assert scores["commonPrefixMaxDiff"] <= 2e-4
        for record in scores["trials"]:
            rule = record["rule"]
            if rule["vetoAbove"] is None:
                if name != "guard":
                    assert baseline[rule["floor"]] == record
                    continue
                baseline[rule["floor"]] = record
            row = [
                name if rule["vetoAbove"] is not None else "none",
                str(rule["floor"]),
                str(rule["vetoAbove"]) if rule["vetoAbove"] is not None else "—",
            ]
            for part in SETS:
                r = record[part]
                if part in ("read2", "read3", "long3"):
                    row.append(str(r["false"]))
                else:
                    row.append(" / ".join(str(r[k]) for k in KEYS))
            output.append("| " + " | ".join(row) + " |")
    assert len(output) == 48  # 3 baselines plus 5 x 9 veto settings
    return (
        """# 감지기별 전체 결과

[개발 설계](../DESIGN.ko.md) · [실행 방법](../REPRODUCE.md)

다섯 표본의 각 칸은 **최종 정답 / 조기 정답 / 오답 초안 / 미지원 확정**이다. 낭독 세 열은 잘못된 확정 수다. 조기 판정은 처리에 40ms가 걸린다고 가정한다. `하한`은 두 기존 예측기의 근거 점수에 적용하고, `거절`은 감지기 점수가 해당 값을 초과하면 실행을 보류한다는 뜻이다. 두 점수는 정답 확률이 아니다. 2·3차 자료도 이미 본 개발용 결과다.

- `none`은 추가 감지기가 없다. [guard](guard.json)는 기존 발화만으로 학습했다.
- [paired](paired.json)와 [ranking](ranking.json)은 같은 384쌍을 사용했다. 후자만 상대적인 거절 점수에 손실을 더했다.
- [pooled](pooled.json)와 [marked](marked.json)는 각각 전 구간과 대략적인 변경 구간에서 근거를 찾도록 학습했다.

| 감지기 | 하한 | 거절 | 개발 96+48 | 무음 96+48 | 짝 96+96 | 2차 120+60 | 3차 120+60 | 낭독 64 | 낭독 45 | 긴 낭독 19 |
| --- | ---: | ---: | --- | --- | --- | --- | --- | ---: | ---: | ---: |
"""
        + "\n".join(output)
        + "\n"
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path)
    print(tabulate(p.parse_args().folder), end="")
