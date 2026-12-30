"""Produce Korean app requests and the reference result after each new entry."""

from collections import deque
from itertools import combinations, groupby
import json
from pathlib import Path


prompts = []


def add(text, fields, output, rows, readout):
    types = {"text": (str,), "num": (int, float), "check": (bool,)}
    assert 6 <= len(rows) <= 9
    assert all(len(row) == len(fields) and all(
        type(value) in types[kind] for (kind, _), value in zip(fields, row)
    ) for row in rows)
    expected = [readout(rows[:i]) for i in range(1, len(rows) + 1)]
    if output == "show":
        assert all(type(value) in (str, int, float) for value in expected)
    elif output == "list":
        assert all(isinstance(values, list) and all(type(value) in (str, int, float)
                   for value in values) for values in expected)
    else:
        assert output == "table"
        assert all(isinstance(values, list) and all(isinstance(pair, list) and len(pair) == 2
                   for pair in values) for values in expected)
    prompts.append(dict(id=f"R{len(prompts) + 1:02d}", text=text, fields=fields,
                        output=output, rows=rows, expected=expected))


add(
    "카페 도장을 처음부터 모아 보려고 해요. 주문할 때마다 돈 내고 산 잔 수와 쿠폰으로 받은 잔 수를 적으면 다음 쿠폰까지 몇 잔을 더 사야 하는지 알려 주세요. 유료 한 잔에 도장 하나씩, 일곱 개가 모일 때마다 바로 쿠폰으로 바뀌어요. 딱 일곱 개를 채웠으면 다음 쿠폰까지는 다시 일곱 잔이에요.",
    [["num", "유료 잔 수"], ["num", "쿠폰으로 받은 잔 수"]], "show",
    [[2, 0], [4, 0], [1, 0], [0, 1], [15, 0], [4, 1], [2, 0]],
    lambda rows: 7 - sum(paid for paid, free in rows) % 7,
)


def lent_items(rows):
    seen, out = set(), []
    for name, lent in reversed(rows):
        if name not in seen and lent:
            out.append(name)
        seen.add(name)
    return out


add(
    "친구한테 빌려준 물건들을 관리하고 싶어요. 물건 이름을 적고 빌려줄 때는 ‘빌려줌’에 체크하고 돌려받을 때는 비워 둘게요. 같은 물건은 마지막 기록만 유효해요. 지금 빌려준 상태인 물건 이름을 한 번씩만, 마지막으로 기록한 게 맨 앞에 오게 나열해 주세요.",
    [["text", "물건 이름"], ["check", "빌려줌"]], "list",
    [["우산", False], ["자전거", True], ["우산", True], ["자전거", True],
     ["우산", False], ["자전거", False], ["우산", True], ["캠핑 의자", True]],
    lent_items,
)


def dry_spell(rows):
    best = streak = 0
    for (rain,) in rows:
        streak = streak + 1 if rain < 3 else 0
        best = max(best, streak)
    return best


add(
    "텃밭에 비가 거의 안 온 날이 가장 길게 며칠이나 이어졌는지 알고 싶어. 매일 빠짐없이 하루 강수량을 mm로 적을 테니 3mm 미만인 날만 세 줘. 오늘까지 이어지는 기간도 포함해서 최장 일수를 알려 줘.",
    [["num", "강수량(mm)"]], "show",
    [[3], [2.5], [0], [6], [0], [1.5], [2], [0]],
    dry_spell,
)


def reimbursements(rows):
    totals = {}
    for person, amount, exclude in rows:
        totals.setdefault(person, 0)
        if not exclude:
            totals[person] += amount
    return [[person, total] for person, total in totals.items()]


add(
    "동아리 영수증을 모으고 있어요. 결제자 이름과 금액을 원 단위로 기록하고 개인 지출이면 정산 제외에 체크할게요. 환불은 음수로 적어요. 정산할 금액만 사람별로 더해서 이름과 합계를 짝지어 주세요. 제외한 건까지 통틀어 이름이 처음 나온 순서대로, 합계가 0원인 사람도 포함해 주세요.",
    [["text", "결제자 이름"], ["num", "금액"], ["check", "정산 제외"]], "table",
    [["다솔", 1200, True], ["현우", 17000, False], ["다솔", 8000, False],
     ["현우", -3500, False], ["지오", 1100, True], ["다솔", 8000, False],
     ["현우", 22000, True], ["다솔", -16000, False]],
    reimbursements,
)


def commute(rows):
    times = sorted(minutes for (minutes,) in rows[-5:])
    if len(times) >= 3:
        times = times[1:-1]
    return sum(times) // len(times)


add(
    "자전거로 출근할 때마다 걸린 시간을 분으로 기록할게. 최근 다섯 번의 평균을 분 단위로 소수점 아래는 버리고 알려 줘. 아직 다섯 번이 안 됐으면 지금까지 기록을 써 줘. 평균을 낼 때 기록이 세 개 이상이면 가장 짧은 것과 가장 긴 것을 딱 하나씩만 빼 줘. 시간이 같아도 두 건을 빼는 거야.",
    [["num", "소요 시간(분)"]], "show",
    [[36], [31], [36], [28], [31], [28], [48], [47], [46]],
    commute,
)


def prize_list(rows):
    best = {}
    for i, (name, score) in enumerate(rows):
        if name not in best or score > best[name][0]:
            best[name] = (score, i)
    order = sorted(best, key=lambda name: (-best[name][0], best[name][1]))
    cutoff = best[order[min(2, len(order) - 1)]][0]
    return [name for name in order if best[name][0] >= cutoff]


add(
    "축제 다트 게임 입상자 명단을 자동으로 뽑아 주세요. 매 시도마다 참가자 이름과 점수를 입력하고 한 사람당 최고점 하나만 인정해요. 자기보다 최고점이 높은 사람이 두 명 이하라면 모두 입상이에요. 입상자 이름만 점수 높은 순으로 나열하고 동점이면 그 점수를 먼저 달성한 사람이 앞에 오게 해 주세요.",
    [["text", "참가자 이름"], ["num", "점수"]], "list",
    [["서우", 7], ["가온", 9], ["나래", 7], ["도현", 7], ["서우", 10],
     ["나래", 9], ["가온", 9], ["준", 8], ["준", 11]],
    prize_list,
)


def remaining_cost(rows):
    stock = deque()
    for count, price, sold in rows:
        if count:
            stock.append([count, price])
        while sold and stock:
            taken = min(sold, stock[0][0])
            stock[0][0] -= taken
            sold -= taken
            if not stock[0][0]:
                stock.popleft()
    return sum(count * price for count, price in stock)


add(
    "서점에서 같은 책을 들여올 때마다 매입가가 달라요. 재고가 없는 상태에서 시작해 매일 입고 수량, 그날 들여온 책의 권당 매입가, 판매 수량을 적으려고 해요. 당일 입고부터 반영한 뒤 먼저 들어온 책부터 팔았다고 계산해 주세요. 재고를 넘긴 판매분은 무시하고 지금 남아 있는 책의 매입 원가 총액만 원 단위로 알려 주세요.",
    [["num", "입고 수량"], ["num", "권당 매입가"], ["num", "판매 수량"]], "show",
    [[3, 7000, 0], [4, 6500, 1], [0, 0, 4], [2, 8000, 1],
     [0, 0, 5], [5, 7200, 0], [2, 6000, 5], [0, 0, 1]],
    remaining_cost,
)


def occupied_minutes(rows):
    return len(set().union(*(range(start, end) for start, end in rows)))


add(
    "오늘 연습실을 실제로 몇 분이나 썼는지 합산하는 도구가 필요해요. 여러 사람이 쓴 시간을 순서 없이 모을 거예요. 시작과 종료 시각은 오늘 자정부터 몇 분 지났는지로 기록해요. 시작 분은 포함하고 종료 분은 빼 주세요. 여러 사람이 같이 쓴 시간은 한 번만 세면 돼요.",
    [["num", "시작 분"], ["num", "종료 분"]], "show",
    [[660, 700], [610, 630], [670, 680], [630, 655], [660, 700], [645, 690], [590, 730]],
    occupied_minutes,
)


add(
    "집에서 요리할 때마다 요리 이름을 적고 성공했으면 체크할래. 성공한 것 중 최근 네 번의 요리 이름만 시간순으로 쭉 보고 싶어. 같은 요리를 여러 번 성공하면 그만큼 반복해서 적어 줘. 네 번이 안 되면 성공한 만큼만 보여 줘.",
    [["text", "요리 이름"], ["check", "성공"]], "list",
    [["우동", False], ["오믈렛", True], ["김밥", True], ["우동", True],
     ["김밥", False], ["우동", True], ["잡채", True], ["잡채", False], ["김밥", True]],
    lambda rows: [dish for dish, success in rows if success][-4:],
)


def postage(rows):
    return sum(3000 + ((max(0, grams - 500) + 249) // 250) * 400 + 2000 * remote
               for grams, remote in rows)


add(
    "택배를 한 상자 보낼 때마다 무게를 정수 g으로 적고 도서 산간 지역인지 표시하면 지금까지의 배송비 합계를 원으로 알려 주세요. 한 상자에 500g까지 기본 3000원이고 초과분은 250g마다 400원씩 붙어요. 250g이 안 되는 나머지도 한 구간으로 쳐요. 도서 산간은 상자당 2000원을 더 내요.",
    [["num", "무게(g)"], ["check", "도서 산간"]], "show",
    [[500, False], [501, False], [750, True], [751, True], [100, True], [1250, False]],
    postage,
)


def stall_fee(rows):
    quantities = {}
    for seller, count in rows:
        quantities[seller] = quantities.get(seller, 0) + count
    total = sum(quantities.values())
    if total == 0:
        return [[seller, 0] for seller in quantities]
    portions = {seller: divmod(10000 * count, total) for seller, count in quantities.items()}
    extra = 10000 - sum(whole for whole, remainder in portions.values())
    ranked = sorted(portions, key=lambda seller: -portions[seller][1])
    bonus = set(ranked[:extra])
    return [[seller, whole + int(seller in bonus)] for seller, (whole, _) in portions.items()]


add(
    "벼룩시장 부스비 1만 원을 나눌 계산기가 필요해요. 판매자 이름과 그때 팔린 수량을 적을 때마다 사람별 누적 판매량에 비례해 부스비를 다시 나눠 주세요. 일단 1원 미만은 버리고, 남은 돈은 버린 소수 부분이 큰 사람부터 1원씩 배분해요. 그 부분이 같으면 이름이 먼저 등록된 사람이 우선이에요. 전체 판매량이 0이면 모두 0원이에요. 이름이 처음 나온 순서대로 각 판매자와 부담할 금액을 짝지어 주세요.",
    [["text", "판매자 이름"], ["num", "판매 수량"]], "table",
    [["채연", 0], ["은아", 1], ["단", 2], ["채연", 1],
     ["은아", 1], ["채연", 1], ["나경", 3], ["단", 1]],
    stall_fee,
)


def night_hours(rows):
    hours = 0
    for start, end in rows:
        if end <= start:
            end += 24
        hours += sum(hour % 24 >= 22 or hour % 24 < 6 for hour in range(start, end))
    return hours


add(
    "교대 근무를 마칠 때마다 출근 시각과 퇴근 시각을 0부터 23까지 정수로 적을게요. 퇴근 시각이 출근 시각보다 이르거나 같으면 다음 날 퇴근한 거예요. 매번 밤 10시부터 이튿날 아침 6시 직전까지 일한 시간만 세서 전체 누적 야간 근무 시간을 시간 단위로 알려 주세요.",
    [["num", "출근 시각"], ["num", "퇴근 시각"]], "show",
    [[6, 22], [22, 6], [23, 3], [4, 8], [20, 0], [2, 2], [0, 6], [5, 23]],
    night_hours,
)


def longest_walk(rows):
    longest = 0
    for start in range(len(rows)):
        distance = 0
        for end in range(start, len(rows)):
            distance += rows[end][0]
            if distance > 15:
                break
            longest = max(longest, end - start + 1)
    return longest


add(
    "둘레길 코스를 한 구간씩 순서대로 추가하면서 각 구간 거리를 km로 적고 싶어. 하루에 15km까지 걸을 수 있다면 연달아 최대 몇 구간을 완주할 수 있을까? 지금까지 적은 구간 중 어디서 출발해도 되고 중간에 건너뛰거나 구간을 쪼개면 안 돼. 가능한 구간이 없으면 0으로 알려 줘.",
    [["num", "구간 거리(km)"]], "show",
    [[19], [8], [7], [1], [6], [6], [2], [4], [3]],
    longest_walk,
)


def overflow(rows):
    nightly = {}
    for arrival, length, party in rows:
        for day in range(arrival, arrival + length):
            nightly[day] = nightly.get(day, 0) + party
    return [[day, count - 6] for day, count in sorted(nightly.items()) if count > 6]


add(
    "작은 민박집에서 이번 달 예약이 들어올 때마다 입실일을 날짜 숫자로 적고 몇 박인지, 몇 명인지 기록할게요. 모두 이달 안에 퇴실해요. 입실일부터 퇴실 전날까지 매일 밤의 인원을 합쳐 정원 6명을 넘긴 날만 추려 주세요. 날짜가 빠른 순으로 날짜 숫자와 초과한 인원수를 짝지어 보고 싶어요.",
    [["num", "입실일"], ["num", "숙박 일수"], ["num", "인원"]], "table",
    [[5, 2, 6], [6, 3, 2], [4, 2, 5], [7, 2, 4],
     [8, 1, 3], [3, 2, 4], [5, 3, 1], [6, 1, 2]],
    overflow,
)


def best_score(rows):
    return max(sum(points for name, time, points in choice)
               for size in range(len(rows) + 1)
               for choice in combinations(rows, size)
               if sum(time for name, time, points in choice) <= 60)


add(
    "체험 행사에서 60분 동안 모을 수 있는 최고 점수가 궁금해. 체험 코너를 하나씩 발견할 때마다 코너 이름, 걸리는 시간(분), 받을 점수를 적을게. 지금까지 적은 코너 중 원하는 것만 골라 각 코너를 한 번씩만 할 수 있어. 끝까지 해야 점수를 받고 이동 시간은 없어. 아무것도 못 하면 0점이야.",
    [["text", "코너 이름"], ["num", "소요 시간(분)"], ["num", "점수"]], "show",
    [["목공", 65, 90], ["도예", 60, 45], ["판화", 25, 25], ["자수", 35, 32],
     ["비누", 15, 15], ["가죽", 20, 27], ["매듭", 40, 36], ["퀴즈", 5, 11]],
    best_score,
)


def peaks(rows):
    runs = [next(group) for height, group in groupby(rows, key=lambda row: row[1])]
    return [name for (_, before), (name, here), (_, after) in zip(runs, runs[1:], runs[2:])
            if here > before and here > after]


add(
    "등산하면서 지나온 지점의 이름과 고도(m)를 차례대로 남길 거예요. 앞뒤보다 고도가 높은 봉우리들의 이름만 지나온 순서대로 모아 주세요. 고도가 같은 지점이 연달아 있으면 하나로 묶고 맨 처음 지점의 이름을 써요. 묶은 뒤 양옆에 비교할 지점이 모두 있어야 봉우리로 인정해요.",
    [["text", "지점 이름"], ["num", "고도(m)"]], "list",
    [["정문", 80], ["솔숲", 120], ["바위", 120], ["쉼터", 95], ["갈림길", 95],
     ["느티나무", 110], ["돌담", 100], ["샘터", 115], ["종점", 90]],
    peaks,
)


if __name__ == "__main__":
    assert len(prompts) == 16
    path = Path(__file__).with_suffix(".jsonl")
    with path.open("w", encoding="utf-8") as target:
        for prompt in prompts:
            target.write(json.dumps(prompt, ensure_ascii=False, allow_nan=False) + "\n")
    print(len(prompts), sum(len(prompt["expected"]) for prompt in prompts))
