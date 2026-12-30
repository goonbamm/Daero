import json
from collections import Counter


def emit(number, requests, fields, output, rows, calculate):
    family = f"P{number:02d}"
    expected = [calculate(rows[:n]) for n in range(1, len(rows) + 1)]
    assert len(set(requests)) == 3
    assert 6 <= len(rows) <= 9 and len({tuple(row) for row in rows}) < len(rows)
    for row in rows:
        assert len(row) == len(fields)
        for (kind, _), value in zip(fields, row):
            assert type(value) == {"text": str, "num": int, "check": bool}[kind]
    for suffix, request in zip("abc", requests):
        print(json.dumps(dict(id=family + suffix, family=family, text=request,
                              fields=fields, output=output, rows=rows,
                              expected=expected), ensure_ascii=False))


emit(1, [
    "마신 물의 양을 밀리리터로 적을 때마다 총 몇 밀리리터 마셨는지 보여줘.",
    "물 마실 때마다 몇 밀리리터인지 하나씩 넣을게. 지금까지 마신 양을 다 더해서 밀리리터로 알려줄래?",
    "물 섭취량 기록하는 거 만들어 줘. 한 번에 마신 양만 밀리리터 단위로 입력하면 누적 섭취량이 바로 밀리리터로 나오게.",
], [["num", "마신 양"]], "show",
    [[200], [150], [200], [0], [350], [50], [125]],
    lambda rows: sum(amount for amount, in rows))


emit(2, [
    "240쪽짜리 책인데 한 번에 읽은 쪽수를 기록할 때마다 남은 쪽수를 보여줘. 다 읽거나 넘어가면 0으로 해 줘.",
    "내가 이번에 몇 쪽 읽었는지 그때그때 넣으면, 총 240쪽 중에 앞으로 몇 쪽 더 읽어야 하는지 바로 알려줄래? 240쪽 이상 읽었으면 남은 건 0쪽이야.",
    "독서 기록용으로 매번 새로 읽은 쪽수만 받을 거야. 240에서 지금까지 읽은 쪽수를 전부 뺀 값을 띄워 주되 0보다 작아지진 않게 해 줘.",
], [["num", "읽은 쪽수"]], "show",
    [[35], [0], [65], [35], [104], [1], [20], [0]],
    lambda rows: max(0, 240 - sum(pages for pages, in rows)))


emit(3, [
    "장 볼 품목 이름이랑 샀는지 여부를 하나씩 입력하면 아직 안 산 품목 이름만 입력 순서대로 보여줘. 같은 이름도 건별로 다 남겨 줘.",
    "장보기 목록을 만들고 싶어. 물건 이름을 적고 이미 산 거면 체크할게. 하나 추가할 때마다 체크 안 된 것들 이름만 적은 순서대로 쭉 띄워 줘. 이름이 겹쳐도 빼지 말고.",
    "품목명하고 구매 여부를 한 건씩 받아서 미구매 목록을 바로 갱신해 줘. 목록엔 이름만 등록한 차례대로 나오면 돼. 똑같은 이름으로 두 번 안 샀다고 넣으면 두 줄 보여줘.",
], [["text", "품목명"], ["check", "구매 여부"]], "list",
    [["사과", True], ["두부", False], ["사과", False], ["우유", True],
     ["두부", False], ["두부", True], ["쪽파", False]],
    lambda rows: [item for item, bought in rows if not bought])


emit(4, [
    "하루 걸음 수를 입력할 때마다 8000보 이상 걸은 날이 총 며칠인지 보여줘.",
    "매일 몇 걸음 걸었는지 한 번씩 적어 둘게. 방금 넣은 날까지 포함해서 8000보를 채운 날만 세어 줘. 딱 8000보도 포함이야.",
    "걷기 목표가 하루에 8000보거든. 하루치 걸음 수 하나씩 넣으면 8000보 넘거나 딱 맞춘 날이 지금까지 며칠인지 바로 알 수 있게 해 줘.",
], [["num", "걸음 수"]], "show",
    [[7999], [8000], [8001], [0], [8000], [6300], [12500], [7999]],
    lambda rows: sum(steps >= 8000 for steps, in rows))


emit(5, [
    "장바구니에 담을 때마다 개당 가격이랑 수량을 넣을게. 지금까지 담은 것들의 총 결제 금액을 원으로 보여줘.",
    "물건 하나에 몇 원인지, 그걸 몇 개 사는지 차례로 적으면 전체 얼마 내야 하는지 원 단위로 바로 계산해 줄래? 입력한 건 다 합쳐 줘.",
    "각 품목마다 원 단위 단가하고 개수를 입력받아 곱한 다음, 앞에서 입력한 품목 금액까지 더한 총액을 그때그때 원으로 띄워 줘.",
], [["num", "단가"], ["num", "수량"]], "show",
    [[1200, 2], [500, 1], [0, 3], [1200, 2], [300, 5], [4500, 1]],
    lambda rows: sum(price * count for price, count in rows))


emit(6, [
    "5킬로미터 달린 시간을 초 단위로 하나씩 입력하면 지금까지 제일 빠른 기록을 초로 보여줘.",
    "매번 5킬로 뛰고 몇 초 걸렸는지만 적을게. 방금 뛴 것까지 통틀어서 가장 짧게 걸린 게 몇 초인지 알려줘.",
    "5킬로미터 달리기 개인 기록을 관리하고 싶어. 완주 시간을 초로 추가할 때마다 전체 기록 중 최솟값을 초 단위로 띄워 줘.",
], [["num", "완주 시간"]], "show",
    [[1675], [1800], [1675], [1610], [1611], [1609], [1609]],
    lambda rows: min(seconds for seconds, in rows))


def sold_items(rows):
    sold = [[name, price] for name, price, sold in rows if sold]
    return sorted(sold, key=lambda row: -row[1])


emit(7, [
    "중고 물품 이름, 가격, 판매 완료 여부를 한 건씩 입력하면 팔린 물건의 이름과 가격만 표로 보여줘. 비싼 순으로, 같은 가격은 입력한 순으로 정렬하고 중복도 그대로 둬.",
    "중고 거래할 때 물건 이름이랑 가격 적고 팔렸으면 체크할게. 하나 등록할 때마다 체크한 건 전부 이름하고 가격 두 칸짜리 표에 넣어 줘. 가격 높은 게 위로 오고 값이 같으면 먼저 적은 게 위야. 같은 거래를 또 써도 따로 보여줘.",
    "판매한 것만 모아서 가격 내림차순으로 보는 표가 필요해. 품명과 가격, 팔렸는지를 입력할 때마다 품명, 가격 순으로 두 열을 갱신해 줘. 동점이면 등록 순서를 따르고 똑같은 항목도 합치지 마.",
], [["text", "품명"], ["num", "가격"], ["check", "판매 완료"]], "table",
    [["선반", 25000, False], ["머그컵", 3000, True], ["스탠드", 12000, True],
     ["화분", 3000, True], ["머그컵", 3000, True], ["의자", 20000, False],
     ["옷걸이", 0, True], ["책상", 45000, True]], sold_items)


def volunteer_hours(rows):
    total = Counter()
    for name, hours in rows:
        total[name] += hours
    return [[name, total[name]] for name in sorted(total, key=lambda n: -total[n])]


emit(8, [
    "봉사자 이름이랑 봉사 시간을 한 건씩 기록하면 이름별로 시간을 합쳐서 이름, 누적 시간 표를 바로 보여줘. 시간이 많은 사람부터, 동점은 이름이 처음 입력된 순서대로 해 줘.",
    "누가 몇 시간 봉사했는지 그때마다 넣을게. 같은 이름이면 한 사람으로 보고 다 더해 줘. 사람마다 이름 옆에 총 봉사 시간이 나오는 표를 갱신해 주는데, 많이 한 순으로 놓고 시간이 같으면 먼저 등장했던 사람이 위야.",
    "봉사 시간을 개인별로 모아 보고 싶어. 이름과 이번 봉사 시간을 입력할 때마다 같은 이름끼리 합산해서 이름과 총시간 두 열로 보여줘. 누적 시간 내림차순이고, 같을 땐 첫 등록이 빠른 순이야.",
], [["text", "이름"], ["num", "봉사 시간"]], "table",
    [["윤아", 2], ["가은", 2], ["민호", 4], ["윤아", 2], ["가은", 3],
     ["민호", 1], ["지수", 0], ["윤아", 1]], volunteer_hours)


def exercise_streak(rows):
    count = 0
    for done, in reversed(rows):
        if not done:
            break
        count += 1
    return count


emit(9, [
    "하루에 한 번 운동했는지만 체크해서 기록하면 지금 며칠째 연속 운동 중인지 보여줘. 안 한 날엔 바로 0으로 돌아가.",
    "매일 운동을 했는지 안 했는지 하나씩 넣을게. 방금 적은 날부터 거꾸로 세서 운동한 날이 며칠 이어졌는지 알려줄래? 방금 안 했다고 넣었으면 0일이야.",
    "운동 여부를 하루치씩 등록할 때마다 현재 연속 운동 일수를 띄워 줘. 했으면 하루 늘고 하루라도 쉬면 0일부터 다시 세면 돼.",
], [["check", "운동 여부"]], "show",
    [[False], [True], [True], [True], [False], [True], [False], [False], [True]],
    exercise_streak)


def arrivals(rows):
    return list(dict.fromkeys(name for name, arrived in rows if arrived))


emit(10, [
    "모임에 올 사람 이름과 도착 여부를 하나씩 입력할 때마다 도착한 사람 이름만 목록으로 보여줘. 같은 이름은 한 번만, 처음 도착 체크된 순서로 두고 나중에 체크가 없어도 지우지 마.",
    "이름 쓰고 도착했으면 체크해서 올릴게. 지금까지 한 번이라도 도착에 체크한 이름들을 바로 쭉 보여줘. 중복은 빼고 처음으로 체크가 들어온 차례대로 해 줘. 체크 안 한 기록은 그냥 무시하면 돼.",
    "모임 도착 명단을 만들자. 매번 이름하고 왔는지 여부를 받을 건데, 안 왔다고 적은 건 건너뛰어. 왔다고 처음 기록된 이름만 그때마다 명단 맨 뒤에 붙여서 전체 이름 목록을 보여줘.",
], [["text", "이름"], ["check", "도착 여부"]], "list",
    [["수빈", False], ["준호", True], ["다은", True], ["수빈", True],
     ["준호", False], ["다은", True], ["현우", False], ["현우", True]], arrivals)


def recent_average(rows):
    recent = [minutes for minutes, in rows[-3:]]
    return sum(recent) / len(recent)


emit(11, [
    "출근에 걸린 시간을 분으로 기록할 때마다 최근 3번의 평균을 분으로 보여줘. 3번이 안 되면 있는 기록만 평균 내 줘.",
    "회사 가는 데 몇 분 걸렸는지 한 번씩 적을게. 방금 쓴 것까지 마지막 3번만 놓고 평균 몇 분인지 바로 알려줘. 처음 한두 번은 그때까지 쓴 걸로 계산해 줘.",
    "출근 시간 기록용으로 소요 시간을 분 단위로 하나씩 받을 거야. 새로 넣은 것부터 최대 3건까지만 거슬러 올라가서 그 기록들의 산술평균을 매번 분으로 띄워 줘.",
], [["num", "소요 시간"]], "show",
    [[30], [42], [36], [30], [51], [27], [30], [42]], recent_average)


def parking_revenue(rows):
    total = 0
    for minutes, small_car in rows:
        billable = max(0, minutes - 30)
        increments = (billable + 9) // 10
        total += increments * (500 if small_car else 1000)
    return total


emit(12, [
    "차마다 주차한 시간은 분으로, 경차 여부는 체크로 입력할게. 한 대당 처음 30분은 무료고 초과분은 10분 단위로 올림해서 1000원씩 받아. 경차는 반값이야. 차를 추가할 때마다 전체 주차 요금 합계를 원으로 보여줘.",
    "주차장 수입이 지금까지 총 몇 원인지 차 한 대씩 등록할 때마다 알고 싶어. 주차한 분 수랑 경차인지만 넣으면 돼. 각각 30분까지 돈 안 받고 그 뒤로 10분에 1000원인데 10분이 안 차도 한 구간으로 쳐. 경차면 계산된 요금에서 50퍼센트 깎아 줘.",
    "주차 요금 누적액을 원 단위로 바로 계산해 줘. 주차 시간 몇 분인지하고 경차 여부를 매번 입력할 거야. 차량별로 30분은 공짜로 빼 주고 나머지는 10분당 1000원씩, 자투리 시간도 10분으로 올려서 계산해. 경차 요금은 절반만 더하면 돼.",
], [["num", "주차 시간"], ["check", "경차 여부"]], "show",
    [[0, False], [30, True], [31, False], [40, True], [41, True],
     [31, False], [60, False], [61, True], [29, False]], parking_revenue)
