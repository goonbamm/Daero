"""독립적으로 작성한 기록형 앱 요청과 각 입력 직후의 정답."""
from collections import Counter
import json


def emit(number, text, fields, output, rows, solve):
    assert 6 <= len(rows) <= 9
    assert len(set(map(tuple, rows))) < len(rows)
    types = {"text": (str,), "num": (int, float), "check": (bool,)}
    for row in rows:
        assert len(row) == len(fields)
        assert all(type(value) in types[kind] for value, (kind, _) in zip(row, fields))
    expected = [solve(rows[:end]) for end in range(1, len(rows) + 1)]
    for answer in expected:
        if output == "table":
            assert all(len(pair) == 2 for pair in answer)
            assert len(dict(answer)) == len(answer)
        elif output == "list":
            assert all(type(item) is str for item in answer)
            assert len(set(answer)) == len(answer)
        else:
            assert output == "show" and type(answer) in (int, float)
    print(json.dumps(dict(id=f"R{number:02d}", text=text, fields=fields, output=output,
                          rows=rows, expected=expected), ensure_ascii=False, allow_nan=False))


emit(1, "텃밭에서 방울토마토를 딸 때마다 개수를 적어 두고 지금까지 모두 몇 개 땄는지 보고 싶어.",
     [["num", "딴 개수"]], "show",
     [[0], [4], [4], [1], [12], [0], [4]],
     lambda records: sum(count for count, in records))


emit(2, "아침 7시 전에 집을 나서는 게 이번 달 목표야. 매일 성공 여부만 체크하면 지금까지 며칠 성공했는지 세 주는 앱 만들어 줘.",
     [["check", "성공 여부"]], "show",
     [[False], [True], [True], [False], [False], [True], [False], [True]],
     lambda records: sum(success for success, in records))


emit(3, "수영장에서 50미터씩 연습 중이야. 한 번 헤엄칠 때마다 걸린 시간을 초 단위로 적을게. 지금까지 제일 빨랐을 때가 몇 초였는지 알려 줘.",
     [["num", "걸린 시간(초)"]], "show",
     [[54.2], [56.1], [54.2], [52.9], [53.1], [52.9], [51.8], [54.4]],
     lambda records: min(seconds for seconds, in records))


emit(4, "비 오는 날 학급 우산을 빌려줄 때마다 아이 이름을 적으려고 해. 한 번이라도 빌려 간 아이들 이름을 중복 없이 모아 줘.",
     [["text", "아이 이름"]], "list",
     [["소율"], ["소율"], ["유빈"], ["소윤"], ["유빈"], ["민호"], ["소율"]],
     lambda records: list(dict.fromkeys(name for name, in records)))


emit(5, "동네 장터에서 수제 비누를 파는데 한 개 가격이랑 팔린 개수가 매번 달라. 이 두 가지를 적으면 지금까지 판매 대금이 모두 얼마인지 계산해 줘.",
     [["num", "한 개 가격"], ["num", "팔린 개수"]], "show",
     [[3500, 1], [3500, 2], [2000, 3], [3500, 2], [0, 1], [1500, 4], [6000, 1]],
     lambda records: sum(price * count for price, count in records))


emit(6, "아기 체온을 잴 때마다 기록해 두고 38도 이상으로 나온 게 몇 번인지 알고 싶어.",
     [["num", "체온(도)"]], "show",
     [[37.9], [38], [38.1], [37], [38], [37.9], [39.2], [38]],
     lambda records: sum(temp >= 38 for temp, in records))


def paid_by_person(records):
    totals = Counter()
    for name, amount in records:
        totals[name] += amount
    return list(totals.items())


emit(7, "여행 경비를 정산하려고 해. 결제한 사람 이름이랑 금액을 적으면 사람마다 지금까지 얼마씩 냈는지 합산해 줘.",
     [["text", "결제한 사람"], ["num", "금액"]], "table",
     [["은수", 18000], ["희진", 9000], ["은수", 18000], ["태호", 0],
      ["희진", 18000], ["태호", 9000], ["태호", 9000], ["은수", 2000]],
     paid_by_person)


def regulars(records):
    visits = Counter(name for name, in records)
    return [name for name, count in visits.items() if count >= 3]


emit(8, "독서 모임에 올 때마다 이름을 적어 두고 세 번째 참석 때 기념 배지를 주려고 해. 지금까지 세 번 이상 온 사람들 이름을 한 명당 한 번씩 모아 줘.",
     [["text", "참석자 이름"]], "list",
     [["연우"], ["민재"], ["연우"], ["서진"], ["민재"], ["연우"], ["민재"], ["연우"], ["서진"]],
     regulars)


emit(9, "알바하는 날마다 식비를 기록하는데 가끔 사장님이 밥을 사 주셔. 금액이랑 사장님이 내셨는지를 적으면 내 돈으로 쓴 식비만 더해 줘.",
     [["num", "금액"], ["check", "사장님이 내심"]], "show",
     [[8500, True], [8500, False], [9000, False], [8500, False],
      [12000, True], [0, False], [9000, True], [5500, False]],
     lambda records: sum(amount for amount, covered in records if not covered))


def stock(records):
    balances = {}
    for name, units, incoming in records:
        balances[name] = balances.get(name, 0) + (units if incoming else -units)
    return list(balances.items())


emit(10, "공방에 재료가 들어오거나 재료를 쓸 때마다 재료명과 수량, 입고 여부를 적을게. 처음엔 재고가 전부 0이야. 재료별로 지금 몇 개 남았는지 알려 주고 다 쓴 것도 0으로 남겨 줘.",
     [["text", "재료명"], ["num", "수량"], ["check", "입고 여부"]], "table",
     [["단추", 5, True], ["지퍼", 3, True], ["단추", 2, False], ["지퍼", 3, False],
      ["단추", 2, False], ["고리", 1, True], ["지퍼", 3, True], ["단추", 1, False], ["고리", 1, False]],
     stock)


def recent_average(records):
    latest = [volume for volume, in records[-3:]]
    return sum(latest) / len(latest)


emit(11, "겨울 난방비가 걱정돼서 매일 가스 사용량을 기록 중이야. 최근 사흘간 하루 평균 사용량을 계산해 줘. 사흘이 안 됐을 땐 기록한 날만으로 평균을 내면 돼.",
     [["num", "하루 가스 사용량"]], "show",
     [[2], [5], [5], [11], [2], [8], [5], [2]],
     recent_average)


def streak(records):
    days = 0
    for minutes, in reversed(records):
        if minutes < 30:
            break
        days += 1
    return days


emit(12, "매일 30분 이상 걷는 게 목표야. 하루에 한 번 그날 걸은 시간을 분으로 적으면 오늘까지 며칠째 연속으로 목표를 채웠는지 알려 줘.",
     [["num", "걸은 시간(분)"]], "show",
     [[29], [30], [30], [45], [29], [30], [0], [50], [30]],
     streak)


emit(13, "친구들이 모임에 몇 명씩 데려올지 답이 자꾸 바뀌네. 답이 올 때마다 친구 이름이랑 동반 인원을 적을 테니 친구별로 가장 최근에 말한 동반 인원만 정리해 줘.",
     [["text", "친구 이름"], ["num", "동반 인원"]], "table",
     [["다빈", 2], ["우진", 0], ["다빈", 1], ["진아", 3],
      ["우진", 2], ["다빈", 1], ["진아", 0], ["우진", 1]],
     lambda records: list(dict(records).items()))


emit(14, "주말 벼룩시장 자원봉사 신청을 받고 있어. 신청자 중에서 만 16세부터 만 19세까지이면서 토요일에 올 수 있는 사람들 이름만 중복 없이 모아 줘.",
     [["text", "이름"], ["num", "만 나이"], ["check", "토요일 참석 가능"]], "list",
     [["은채", 15, True], ["지민", 16, False], ["하준", 16, True],
      ["민지", 19, True], ["세호", 20, True], ["수빈", 19, False],
      ["태경", 17, True], ["태경", 17, True], ["지수", 18, True]],
     lambda records: list(dict.fromkeys(name for name, age, saturday in records if saturday and 16 <= age <= 19)))


def leaders(records):
    votes = Counter(film for film, in records)
    best = max(votes.values())
    return [film for film, count in votes.items() if count == best]


emit(15, "동네 영화제 관객 투표를 집계하려고 해. 한 표씩 영화 제목을 적으면 그때까지 가장 많은 표를 받은 작품의 제목을 알려 줘. 공동 1위는 전부 한 번씩 알려 줬으면 해.",
     [["text", "영화 제목"]], "list",
     [["빈 화분"], ["우체국 앞"], ["우체국 앞"], ["세 번째 봄"], ["빈 화분"],
      ["세 번째 봄"], ["세 번째 봄"], ["빈 화분"], ["우체국 앞"]],
     leaders)


def printing(records):
    total = 0
    for sheets, bound in records:
        total += 100 * min(10, sheets) + 70 * max(0, sheets - 10)
        if bound:
            total += 1500
    return total


emit(16, "복사집에서 주문할 때마다 장수랑 제본 여부를 적어 두고 지금까지 총 얼마를 썼는지 알고 싶어. 한 주문에서 처음 10장까지는 장당 100원, 11장째부터는 장당 70원이고 제본하면 주문 한 건에 1,500원이 더 들어.",
     [["num", "장수"], ["check", "제본 여부"]], "show",
     [[9, False], [10, False], [11, False], [10, True], [11, True],
      [11, True], [1, False], [20, True], [9, True]],
     printing)
