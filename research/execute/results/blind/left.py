from collections import Counter
from hashlib import sha256
import json
from pathlib import Path

cases = []


def record(text, fields, kind, rows, answer):
    expected = [answer(rows[:i]) for i in range(1, len(rows) + 1)]
    cases.append(dict(id=f"R{len(cases) + 1:02d}", text=text, fields=fields,
                      output=kind, rows=rows, expected=expected))


def single(values):
    return [[v] for v in values]


record("책 읽을 때마다 읽은 쪽수를 적고 지금까지 총 몇 쪽 읽었는지 보고 싶어.",
       [["num", "읽은 쪽수"]], "show", single([12, 1, 12, 25, 100, 3, 12]),
       lambda rows: sum(x for x, in rows))

record("잡은 물고기 길이를 한 마리씩 센티미터로 적어서 평균 길이를 알고 싶어요.",
       [["num", "길이"]], "show", single([14, 14, 20, 12, 15, 27, 17]),
       lambda rows: sum(x for x, in rows) / len(rows))

record("모임 때마다 텀블러를 가져왔는지 남겨서 가져온 횟수를 세고 싶어.",
       [["check", "텀블러를 가져왔는지"]], "show",
       single([False, False, True, False, True, True, False]),
       lambda rows: sum(1 for brought, in rows if brought))

record("제빵 연습할 때마다 빵 이름이랑 점수를 적고 90점 이상 받은 빵 이름만 모아 보고 싶어. 같은 빵도 두 번 통과하면 두 번 다 넣어 줘.",
       [["text", "빵 이름"], ["num", "점수"]], "list",
       [["식빵", 89], ["단팥빵", 90], ["식빵", 91], ["식빵", 90],
        ["소금빵", 74], ["단팥빵", 90], ["크루아상", 100]],
       lambda rows: [name for name, score in rows if score >= 90])

record("벼룩시장에서 물건이 팔릴 때마다 품목이랑 팔린 개수를 적고 품목별로 모두 몇 개씩 팔렸는지 알고 싶어.",
       [["text", "품목"], ["num", "팔린 개수"]], "table",
       [["엽서", 3], ["손수건", 1], ["엽서", 3], ["엽서", 1],
        ["스티커", 10], ["손수건", 4], ["스티커", 1]],
       lambda rows: [[name, sum(q for item, q in rows if item == name)]
                     for name in dict.fromkeys(item for item, q in rows)])

record("줄넘기 할 때마다 안 걸리고 몇 번 했는지 기록해서 최고 기록이 몇 번인지 알려 줘.",
       [["num", "연속 횟수"]], "show", single([0, 12, 12, 7, 18, 0, 31]),
       lambda rows: max(x for x, in rows))

record("친구 밥값을 대신 낼 때마다 얼마를 냈는지랑 돌려받았는지를 적을게. 아직 못 받은 돈이 총 얼마인지 알고 싶어.",
       [["num", "금액"], ["check", "돌려받았는지"]], "show",
       [[8500, True], [10000, False], [8500, False], [10000, True],
        [10000, False], [7500, True], [15000, False]],
       lambda rows: sum(paid for paid, returned in rows if not returned))

record("산책하다 새를 한 마리 볼 때마다 새 이름을 남기면 종류별로 몇 마리씩 봤는지 볼 수 있을까?",
       [["text", "새 이름"]], "table",
       single(["참새", "참새", "까치", "직박구리", "참새", "까치", "백로"]),
       lambda rows: [[name, count] for name, count in Counter(b for b, in rows).items()])

record("아침마다 집에서 역까지 걸린 시간을 분으로 적고 제일 빨리 간 날엔 몇 분 걸렸는지 알고 싶어.",
       [["num", "걸린 시간"]], "show", single([19, 22, 14, 14, 17, 9, 12]),
       lambda rows: min(x for x, in rows))

record("천을 살 때마다 미터당 가격이랑 몇 미터 샀는지를 적어서 천 사는 데 든 돈을 전부 합쳐 보고 싶어요.",
       [["num", "미터당 가격"], ["num", "산 길이"]], "show",
       [[3200, 1], [4000, 2], [3200, 1], [5000, 0.5],
        [8000, 1.5], [3200, 3], [5000, 2]],
       lambda rows: sum(price * length for price, length in rows))

record("캠핑 갈 때마다 캠핑장 이름을 적어 둘 테니 지금껏 가 본 곳을 중복 없이 보고 싶어.",
       [["text", "캠핑장 이름"]], "list",
       single(["솔숲", "솔숲", "은하수", "솔숲", "큰바위", "은하수", "솔숲길"]),
       lambda rows: list(dict.fromkeys(name for name, in rows)))

record("농구 연습 때마다 던진 슛 수와 들어간 슛 수를 남기면 지금껏 놓친 슛이 총 몇 개인지 알려 줘.",
       [["num", "던진 슛 수"], ["num", "들어간 슛 수"]], "show",
       [[10, 10], [10, 0], [20, 12], [20, 12], [10, 9], [5, 5], [15, 7]],
       lambda rows: sum(shots - hits for shots, hits in rows))

record("오락실에서 게임 이름이랑 점수를 기록해 두고 게임마다 최고 점수가 몇 점인지 보고 싶어.",
       [["text", "게임 이름"], ["num", "점수"]], "table",
       [["우주선", 0], ["우주선", 45], ["보물찾기", 30], ["우주선", 45],
        ["보물찾기", 10], ["우주선", 35], ["핀볼", 60], ["보물찾기", 70]],
       lambda rows: [[name, max(s for game, s in rows if game == name)]
                     for name in dict.fromkeys(g for g, s in rows)])

record("버스킹 할 때마다 모금액을 기록해서 50만 원을 채우려면 얼마가 더 필요한지 알려 줘. 목표를 넘기면 0원으로 봐 줘.",
       [["num", "모금액"]], "show",
       single([0, 100000, 100000, 250000, 49900, 100, 10000, 20000]),
       lambda rows: max(0, 500000 - sum(amount for amount, in rows)))

record("매일 몇 시간 잤는지랑 아침에 개운했는지를 적어 두고 7시간 이상 잤는데도 개운하지 않았던 날이 며칠인지 알고 싶어.",
       [["num", "수면 시간"], ["check", "개운했는지"]], "show",
       [[6.5, False], [7, True], [7, False], [8, False],
        [9, True], [6, True], [7, False], [7.5, False]],
       lambda rows: sum(1 for hours, fresh in rows if hours >= 7 and not fresh))

record("달리기할 때마다 뛴 거리를 킬로미터로 적고 최근 세 번 뛴 거리만 보고 싶어. 세 번이 안 됐으면 있는 대로 다 보여 줘.",
       [["num", "뛴 거리"]], "list", single([3, 5, 3, 7.5, 2, 2, 4.5]),
       lambda rows: [distance for distance, in rows[-3:]])


def validate(data):
    assert [r["id"] for r in data] == [f"R{i:02d}" for i in range(1, 17)]
    assert len({r["text"] for r in data}) == len(data)
    types = {"num": (int, float), "check": (bool,), "text": (str,)}
    for case in data:
        rows = case["rows"]
        assert len(rows) == len(case["expected"]) >= 6
        assert len(set(map(tuple, rows))) < len(rows)
        for row in rows:
            assert len(row) == len(case["fields"])
            for value, (key, name) in zip(row, case["fields"]):
                assert name and type(value) in types[key]
        for result in case["expected"]:
            if case["output"] == "show":
                assert type(result) in types["num"]
            elif case["output"] == "table":
                assert type(result) is list
                assert all(type(k) is str and type(v) in types["num"] for k, v in result)
                assert len(dict(result)) == len(result)
            else:
                assert case["output"] == "list" and type(result) is list
                assert all(type(v) in (str, int, float) for v in result)
    assert [c["expected"][-1] for c in data] == [
        165, 17, 3, ["단팥빵", "식빵", "식빵", "단팥빵", "크루아상"],
        [["엽서", 7], ["손수건", 5], ["스티커", 11]], 31, 43500,
        [["참새", 3], ["까치", 2], ["직박구리", 1], ["백로", 1]], 9, 48500,
        ["솔숲", "은하수", "큰바위", "솔숲길"], 35,
        [["우주선", 45], ["보물찾기", 70], ["핀볼", 60]], 0, 4, [2, 2, 4.5]
    ]


if __name__ == "__main__":
    validate(cases)
    source = Path(__file__)
    dest = source.with_suffix(".jsonl")
    dest.write_text("".join(json.dumps(r, ensure_ascii=False, allow_nan=False) + "\n"
                            for r in cases), encoding="utf-8")
    reopened = [json.loads(line) for line in dest.read_text(encoding="utf-8").splitlines()]
    assert cases == reopened
    validate(reopened)
    for f in [source, dest]:
        print(f.name, sha256(f.read_bytes()).hexdigest())
    print(len(cases), sum(len(r["rows"]) for r in cases),
          dict(Counter(c["output"] for c in cases)))
