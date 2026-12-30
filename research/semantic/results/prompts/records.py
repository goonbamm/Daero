"""문항마다 첫 기록부터 현재 기록까지 다시 계산한다."""
import json
from math import ceil


def record(number, text, fields, output, rows, solve):
    assert 6 <= len(rows) <= 9
    for row in rows:
        assert len(row) == len(fields)
        for (kind, _), value in zip(fields, row):
            assert type(value) in {"text": (str,), "num": (int, float), "check": (bool,)}[kind]
    expected = [solve(rows[:i]) for i in range(1, len(rows) + 1)]
    for result in expected:
        if output == "show":
            assert type(result) in (int, float)
        elif output == "list":
            assert isinstance(result, list) and all(isinstance(x, str) for x in result)
        else:
            assert output == "table" and isinstance(result, list)
            assert all(len(pair) == 2 and type(pair[0]) is str and type(pair[1]) in (int, float) for pair in result)
            assert len(dict(result)) == len(result)
    print(json.dumps(dict(id=f"R{number:02}", text=text, fields=fields, output=output, rows=rows, expected=expected),
                     ensure_ascii=False, allow_nan=False))


def names(rows):
    return list(dict.fromkeys(row[0] for row in rows))


def distance(rows):
    return sum(km for km, in rows)


record(1, "산책할 때마다 걸은 거리를 km로 적어 두고 싶어. 지금까지 몇 km 걸었는지 전부 더해 줘.",
       [("num", "걸은 거리")], "show",
       [[1.5], [2], [0], [1.5], [0.5], [4], [2.5]], distance)


def finished(rows):
    return list(dict.fromkeys(title for title, done in rows if done))


record(2, "독서 모임에서 책 제목이랑 그날 끝까지 읽었는지를 기록하려고 해요. 한 번이라도 다 읽은 책의 제목만 모아 주세요. 다시 읽은 책도 제목은 한 번만 나오면 돼요.",
       [("text", "책 제목"), ("check", "다 읽음")], "list",
       [["파도", False], ["여름밤", True], ["파도", True], ["골목길", False],
        ["여름밤", True], ["파도", False], ["새벽 산책", True], ["골목길", True]], finished)


def market(rows):
    return [[item, sum(price * count for name, price, count in rows if name == item)] for item in names(rows)]


record(3, "장터에서 물건이 팔릴 때마다 품목, 개당 판매가, 팔린 개수를 적을게. 같은 물건도 가격이 바뀔 때가 있어. 매번 실제로 받은 금액을 합쳐서 품목별 매출이 얼마인지 알고 싶어.",
       [("text", "품목"), ("num", "개당 판매가"), ("num", "팔린 개수")], "table",
       [["비누", 3000, 2], ["수세미", 1500, 3], ["비누", 2500, 1], ["책갈피", 800, 4],
        ["수세미", 1500, 3], ["비누", 2000, 5], ["책갈피", 1000, 1]], market)


def focused_days(rows):
    return sum(minutes >= 60 and not phone for minutes, phone in rows)


record(4, "자격증 공부를 매일 한 번씩 기록할 거야. 공부한 시간은 분으로 적고 도중에 휴대폰을 봤는지도 남길게. 휴대폰을 한 번도 안 보고 60분 이상 공부한 날이 총 며칠인지 세어 줘.",
       [("num", "공부 시간"), ("check", "휴대폰을 봄")], "show",
       [[59, False], [60, False], [90, True], [0, False], [60, True], [61, False], [60, False], [120, False]], focused_days)


def jumps(rows):
    return [[child, max(cm for who, cm in rows if who == child)] for child in names(rows)]


record(5, "체육 시간에 제자리멀리뛰기를 여러 번 해요. 뛸 때마다 학생 이름과 거리(cm)를 적으면 학생마다 가장 멀리 뛴 거리가 얼마였는지 알고 싶어요.",
       [("text", "학생 이름"), ("num", "거리")], "table",
       [["세빈", 132], ["은재", 147], ["세빈", 126], ["도현", 119], ["은재", 147],
        ["세빈", 149], ["도현", 121], ["은재", 139]], jumps)


def checked_out(rows):
    latest = dict(rows)
    return [tool for tool, borrowed in latest.items() if borrowed]


record(6, "공방 공구를 빌려 가거나 돌려줄 때마다 공구 이름과 대여 중인지 여부를 남길게요. 같은 이름의 공구는 하나씩만 있어요. 공구마다 가장 최근 기록을 기준으로 지금 대여 중인 공구 이름만 알고 싶어요.",
       [("text", "공구 이름"), ("check", "대여 중")], "list",
       [["망치", True], ["줄자", True], ["망치", False], ["줄자", False], ["망치", True],
        ["니퍼", True], ["니퍼", True], ["망치", False], ["줄자", True]], checked_out)


def commute(rows):
    times = [minutes for minutes, remote in rows if not remote]
    return sum(times) / len(times) if times else 0


record(7, "출근에 걸린 시간과 재택근무 여부를 매일 적어 보려고 합니다. 재택근무일은 빼고 사무실에 출근한 날만 평균 몇 분이 걸렸는지 계산해 주세요. 아직 출근한 날이 없으면 0분으로 봐 주세요.",
       [("num", "출근 시간(분)"), ("check", "재택근무")], "show",
       [[0, True], [0, True], [32, False], [41, False], [35, False], [0, True], [32, False], [40, False]], commute)


def stock(rows):
    balances = {}
    for color, amount, outbound in rows:
        balances[color] = balances.get(color, 0) + (-amount if outbound else amount)
    return list(balances.items())


record(8, "뜨개실 재고를 색상별로 관리하고 싶어. 처음엔 전부 0타래야. 색상, 타래 수, 출고인지 여부를 적을 때마다 출고면 빼고 입고면 더해 줘. 다 써서 0타래가 된 색상까지 포함해서 색상마다 지금 몇 타래 남았는지 알려 줘.",
       [("text", "색상"), ("num", "타래 수"), ("check", "출고")], "table",
       [["연두", 8, False], ["보라", 3, False], ["연두", 5, True], ["보라", 3, True],
        ["연두", 3, True], ["남색", 2, False], ["보라", 3, False], ["남색", 2, False]], stock)


def qualified(rows):
    return [team for team in names(rows) if sum(points for who, points in rows if who == team) >= 100]


record(9, "퀴즈 대회에서 매 라운드마다 팀 이름과 획득 점수를 남길 거야. 감점은 음수로 적어. 현재 누적 점수가 100점 이상인 팀 이름만 한 번씩 알려 줘. 감점으로 다시 100점 아래가 된 팀은 빠져야 해.",
       [("text", "팀 이름"), ("num", "획득 점수")], "list",
       [["고래", 99], ["솔개", 100], ["고래", 1], ["솔개", -1], ["고래", 20],
        ["들쥐", 101], ["고래", -21], ["솔개", 1], ["들쥐", 0]], qualified)


def best_streak(rows):
    best = run = 0
    for ordered, in rows:
        run = 0 if ordered else run + 1
        best = max(best, run)
    return best


record(10, "배달 음식을 줄이는 중이야. 하루도 빼먹지 않고 날짜순으로 그날 배달을 시켰는지만 기록할게. 지금까지 배달을 안 시킨 날이 최장 며칠 연속이었는지 궁금해.",
       [("check", "배달을 시킴")], "show",
       [[True], [False], [False], [True], [False], [True], [False], [False], [False]], best_streak)


def attendance(rows):
    return [[person, sum(who == person and present for who, present in rows)] for person in names(rows)]


record(11, "합창단 연습 때마다 단원 이름하고 참석 여부를 남기려고 해요. 단원별로 참석한 횟수를 합산해 주세요. 결석 기록만 있는 단원도 0회로 포함해 주세요.",
       [("text", "단원 이름"), ("check", "참석")], "table",
       [["현수", False], ["가영", True], ["가영", True], ["하린", False], ["현수", True],
        ["가영", False], ["하린", False], ["현수", True]], attendance)


def parking(rows):
    return sum(500 * ceil(max(minutes - 30, 0) / 10) for minutes, in rows)


record(12, "주차할 때마다 몇 분 동안 주차했는지 적고 이제까지 쓴 주차비 총액을 원으로 알고 싶어요. 매번 처음 30분은 무료이고 그 뒤에는 10분당 500원이에요. 초과 시간이 10분 단위로 딱 안 떨어지면 남은 시간도 10분으로 쳐요.",
       [("num", "주차 시간(분)")], "show",
       [[29], [30], [31], [40], [41], [60], [31], [0]], parking)


def purchase_cost(rows):
    result = []
    for name in names(rows):
        orders = [(kg, won) for fruit, kg, won in rows if fruit == name]
        result.append([name, sum(won for _, won in orders) / sum(kg for kg, _ in orders)])
    return result


record(13, "과일을 도매로 살 때마다 과일 이름이랑 산 무게(kg), 그때 낸 총금액(원)을 기록할게. 과일별로 지금까지 쓴 돈을 그 과일의 총무게로 나눠서 평균적으로 1kg에 얼마였는지 계산해 줘.",
       [("text", "과일 이름"), ("num", "산 무게"), ("num", "총금액")], "table",
       [["자두", 2, 9000], ["참외", 4, 12000], ["자두", 1, 6000], ["참외", 1, 4000],
        ["배", 5, 22500], ["자두", 3, 12000], ["배", 5, 22500], ["참외", 3, 8000]], purchase_cost)


def suitable(rows):
    return list(dict.fromkeys(place for place, seats, rent, piano in rows if seats >= 12 and rent <= 50000 and piano))


record(14, "작은 발표회 장소를 알아보고 있어요. 후보를 찾을 때마다 장소 이름과 좌석 수, 시간당 대관료, 피아노가 있는지를 기록할게요. 12명 이상 앉을 수 있고 시간당 5만 원 이하이면서 피아노도 있는 곳의 이름만 추려 주세요. 같은 곳이 여러 번 조건을 만족해도 한 번만 넣어 주세요.",
       [("text", "장소 이름"), ("num", "좌석 수"), ("num", "시간당 대관료"), ("check", "피아노 있음")], "list",
       [["나무홀", 11, 40000, True], ["솔방", 12, 50000, True], ["은행홀", 15, 50001, True],
        ["하늘방", 18, 35000, False], ["물결홀", 13, 49999, True], ["솔방", 12, 50000, True],
        ["별채", 12, 20000, True], ["정원홀", 25, 50000, False]], suitable)


def cafe(rows):
    total = 0
    for price, cups, own_cup in rows:
        total += cups * max(0, price - (300 if own_cup else 0))
    return total


record(15, "동네 행사에서 음료를 팔고 있어. 한 주문에 같은 가격의 음료만 담아. 한 잔 가격과 잔 수, 개인 컵 사용 여부를 주문마다 적을게. 개인 컵을 쓰는 주문은 한 잔마다 300원씩 깎고 한 잔 값은 최저 0원이야. 할인까지 반영해서 지금까지 받은 돈이 총 얼마인지 알려 줘.",
       [("num", "한 잔 가격"), ("num", "잔 수"), ("check", "개인 컵 사용")], "show",
       [[1200, 2, True], [1000, 1, False], [300, 4, True], [200, 2, True],
        [1200, 2, True], [500, 3, False], [500, 3, True]], cafe)


def late_fees(rows):
    due = {}
    for member, days, waived in rows:
        fee = 0 if waived else min(2000, max(0, days - 2) * 500)
        due[member] = due.get(member, 0) + fee
    return list(due.items())


record(16, "장난감 도서관에서 반납 한 건마다 회원 이름, 연체 일수, 면제 여부를 적습니다. 연체 첫 이틀은 봐 주고 3일째부터 하루에 500원씩 받는데 한 건당 최대 2천 원까지만 받아요. 면제된 건은 0원입니다. 낼 돈이 없는 회원까지 포함해서 회원별 연체료 합계를 알고 싶어요.",
       [("text", "회원 이름"), ("num", "연체 일수"), ("check", "면제")], "table",
       [["보람", 2, False], ["시우", 3, False], ["민영", 9, True], ["보람", 6, False],
        ["시우", 7, False], ["보람", 3, False], ["민영", 0, False], ["가온", 5, False], ["시우", 4, True]], late_fees)
