"""Count completed local judgments without printing requests, IDs or reviewer notes."""

import argparse
import json
from collections import Counter
from pathlib import Path


def read(path):
    return json.loads(path.read_bytes())


def inspect(root, review_file, details=False):
    blank = read(root / "review.json")
    if review_file.stat().st_size > 1_000_000:
        raise ValueError("검수본은 1 MB 이하여야 합니다.")
    incoming = read(review_file)
    if (
        not isinstance(incoming, dict)
        or incoming.get("version") != blank["version"]
        or not isinstance(incoming.get("rows"), list)
        or len(incoming["rows"]) != len(blank["rows"])
    ):
        raise ValueError("검수표 버전이나 표본 수가 다릅니다.")
    ids = [r["id"] for r in blank["rows"]]
    if len(set(ids)) != 60:
        raise ValueError("원본 표본을 확인하세요.")
    names = {"pass": "일치", "revise": "수정 필요", "hold": "보류", None: "미검수"}
    weights = Counter()
    for index, (key, row) in enumerate(zip(ids, incoming["rows"], strict=True), 1):
        if (
            not isinstance(row, dict)
            or key != row.get("id")
            or "judgement" not in row
            or row["judgement"] not in tuple(names)
            or not isinstance(row.get("note"), str)
            or len(row["note"].encode("utf-16-le", errors="surrogatepass")) > 4000
        ):
            raise ValueError(f"검수표 {index}번을 확인하세요.")
        weights[row["judgement"]] += 1
    lines = ["  ".join(f"{label} {weights[key]}" for key, label in names.items())]
    if details:
        if weights[None]:
            lines.append("표본 60건의 판정을 마치면 기존 선별 사유를 표시합니다.")
            return lines
        targets = {
            r["id"]: r["root"]
            for r in map(
                json.loads, (root / "train/targets.jsonl").read_bytes().splitlines()
            )
        }
        hold = read(root / "routing/report.json")["conservative"]["hold"]
        reasons = {
            "action": "응답 방식 불일치",
            "options": "질문 선택지 차이",
            "shared": "개발 자료와 계산 중복",
        }
        for i, row in enumerate(incoming["rows"], 1):
            source = targets[row["id"]]
            flags = [text for code, text in reasons.items() if source in hold[code]]
            lines.append(
                f"{i:02d}  {source}  {names[row['judgement']]}  "
                + (" / ".join(flags) if flags else "선별본에 포함")
            )
    return lines


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("review", type=Path)
    parser.add_argument("--data", type=Path, default=Path.cwd())
    parser.add_argument("--details", action="store_true")
    args = parser.parse_args()
    try:
        lines = inspect(args.data, args.review, args.details)
    except (ValueError, OSError, KeyError, TypeError):
        parser.error("검수본, 버전과 전체 자료 경로를 확인하세요.")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
