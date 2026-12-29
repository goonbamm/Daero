"""Additional training registers and out-of-scope controls. Never reads test utterances."""

import json
import random

from corpus import build


def extra():
    rng = random.Random(8310)
    out = []

    def put(s, k=None):
        out.append(
            {
                "id": f"more{len(out):03}",
                "split": "train" if k else "negative",
                "seed": 195000 + len(out),
                "voice": rng.choice(["M1", "F1", "M2", "F2", "M3", "F3"]),
                "text": s,
                "target": k,
            }
        )

    for row in build():
        if row["split"] != "train" or int(row["id"][5:]) % 4:
            continue
        f, g, o, test, v = k = row["target"]
        noun = f + ("를" if f in ["점수", "무게"] else "을")
        n = {0: "", 10: "십", 20: "이십"}[v]
        key = "팀마다 " if g else ""
        scope = "팀별로 " if g else ""
        op = {"sum": "모두 더해 줘", "mean": "평균이 궁금해", "high": "최대가 얼마야"}[
            o
        ]
        op2 = {"sum": "합계를", "mean": "평균을", "high": "최댓값을"}[o]
        cut = {"none": "", "ge": n + " 이상인 것만 ", "gt": n + "보다 큰 것만 "}[test]
        cond = {"none": "", "ge": n + " 이상인 ", "gt": n + " 초과인 "}[test]
        put(f"내가 {noun} 적을게. {scope}{cut}{op}.", k)
        put(f"{cond}{field_particle(f)} 있으면 {key}{op2} 보고 싶어.", k)
    for item in ["점수", "금액", "시간", "무게", "지출", "매출", "전화번호", "온도"]:
        for tmpl in [
            "{} 기록은 지워 줘.",
            "엑셀에서 {} 합계를 가져와 줘.",
            "{} 사진을 찍어 줘.",
            "팀별 {} 기록을 친구에게 보내 줘.",
            "내일 {} 확인하라고 알려 줘.",
            "지금 {} 알려 줄래?",
        ]:
            put(tmpl.format(item))
    for item in [
        "타이머를 맞춰 줘",
        "노래를 들려 줘",
        "일정을 열어 줘",
        "날씨가 어때",
        "메모를 저장해 줘",
        "버스를 찾아 줘",
        "장보기 목록이 필요해",
        "운동을 시작하고 싶어",
    ]:
        for prefix in ["", "잠시만, ", "부탁이 있어. "]:
            put(prefix + item + ".")
    return out


def field_particle(f):
    return f + ("가" if f in ["점수", "무게"] else "이")


if __name__ == "__main__":
    for r in extra():
        print(json.dumps(r, ensure_ascii=False, separators=(",", ":")))
