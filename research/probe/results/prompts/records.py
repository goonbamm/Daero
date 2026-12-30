"""Emit Korean event-entry requests and reference answers as UTF-8 JSON Lines."""

import json
from collections import Counter, defaultdict
from math import ceil


def emit(number, text, fields, output, rows, solve):
    expected = [solve(rows[:end]) for end in range(1, len(rows) + 1)]
    assert 6 <= len(rows) <= 9
    for row in rows:
        assert len(row) == len(fields)
        for value, (kind, _) in zip(row, fields):
            assert type(value) is {"text": str, "num": int, "check": bool}[kind]
    for answer in expected:
        if output == "show":
            assert type(answer) in (int, float)
        elif output == "list":
            assert isinstance(answer, list) and all(type(item) is str for item in answer)
        else:
            assert output == "table" and isinstance(answer, list)
            assert all(type(k) is str and type(v) in (int, float) for k, v in answer)
    print(json.dumps(dict(id=f"R{number:02}", text=text, fields=fields, output=output,
                          rows=rows, expected=expected), ensure_ascii=False, allow_nan=False))


emit(1, "계단 오르기 도전 중이야. 한 번에 오른 층수를 적을 때마다 지금까지 총 몇 층을 올랐는지 보여 줘.",
     [["num", "오른 층수"]], "show",
     [[4], [12], [4], [0], [1], [20], [3]],
     lambda rows: sum(n for n, in rows))


emit(2, "공방 체험 예약을 한 건씩 받을 때 예약자 이름과 예약금 입금 여부를 남길래요. 입력할 때마다 아직 입금하지 않은 예약이 몇 건인지 알려 주세요. 이름이 같아도 각각 다른 예약이에요.",
     [["text", "예약자 이름"], ["check", "예약금 입금"]], "show",
     [["민서", True], ["규리", False], ["서진", False], ["민서", False],
      ["재원", True], ["규리", False], ["시은", True]],
     lambda rows: sum(not paid for _, paid in rows))


emit(3, "자유형 50m를 한 번 마칠 때마다 걸린 시간을 초 단위로 입력하고 싶어. 그때까지 가장 빨리 들어온 기록을 초로 바로 보여 줘.",
     [["num", "기록(초)"]], "show",
     [[52], [54], [49], [49], [51], [46], [47]],
     lambda rows: min(seconds for seconds, in rows))


emit(4, "도시락 주문이 들어올 때마다 메뉴명과 일회용 수저가 필요한지 기록할게요. 포장대에서 볼 수 있게 수저를 요청한 주문의 메뉴명만 접수 순서대로 바로 보여 주세요. 같은 메뉴가 여러 번 나오면 그 횟수만큼 나열해 주세요.",
     [["text", "메뉴명"], ["check", "수저 필요"]], "list",
     [["제육", False], ["두부조림", True], ["제육", True], ["두부조림", True],
      ["연어", False], ["제육", False], ["돈가스", True]],
     lambda rows: [name for name, need in rows if need])


emit(5, "장터에서 물건을 팔 때마다 개당 가격을 원으로 쓰고 팔린 개수도 넣을 거야. 거래마다 가격이 달라서 각 거래의 단가에 수량을 곱해 더한 누적 매출을 그때그때 원으로 보고 싶어.",
     [["num", "개당 가격(원)"], ["num", "판매 개수"]], "show",
     [[1200, 3], [500, 1], [1200, 2], [0, 1], [500, 6], [1200, 3], [150, 11]],
     lambda rows: sum(price * qty for price, qty in rows))


def valid_mean(rows):
    scores = [score for score, trial in rows if not trial]
    return sum(scores) / len(scores) if scores else 0


emit(6, "사격 훈련에서 한 발 쏠 때마다 점수와 연습탄 여부를 입력할게. 연습탄을 제외한 지금까지의 평균 점수를 매번 반올림 없이 보여 줘. 실전탄이 한 발도 없으면 0으로 표시하고 실전에서 쏜 0점은 평균에 포함해 줘.",
     [["num", "점수"], ["check", "연습탄"]], "show",
     [[10, True], [9, False], [0, False], [9, False], [8, True], [7, False], [5, False], [0, True]],
     valid_mean)


emit(7, "플리마켓 입구에서 손목띠 번호를 문자로 한 명씩 기록할 거예요. 재입장한 사람은 한 번만 세서 지금까지 몇 명이 다녀갔는지 계속 보여 주세요. 번호는 적은 글자가 완전히 같을 때만 같은 걸로 쳐요. 앞자리 0도 중요해요.",
     [["text", "손목띠 번호"]], "show",
     [["007"], ["031"], ["007"], ["7"], ["031"], ["070"], ["7"], ["007"]],
     lambda rows: len(set(code for code, in rows)))


emit(8, "독서 모임에서 한 사람씩 다음 달에 읽고 싶은 책 제목을 하나씩 말하면 그대로 입력하려고 해. 한 표씩 들어올 때마다 책 제목별 득표수를 표로 보여 줘. 제목이 처음 나온 순서를 유지해 줘.",
     [["text", "책 제목"]], "table",
     [["광장"], ["파과"], ["파과"], ["광장"], ["모순"], ["파과"], ["소년이 온다"], ["모순"]],
     lambda rows: list(Counter(book for book, in rows).items()))


def balances(rows):
    stock = defaultdict(int)
    for item, units, outgoing in rows:
        stock[item] += -units if outgoing else units
    return list(stock.items())


emit(9, "창고 물품이 오갈 때마다 품목과 수량을 적고 출고일 때만 체크할게요. 품목별 시작 재고는 0이에요. 입고는 더하고 출고는 뺀 현재 수량을 매번 표로 보여 주세요. 처음 기록한 품목 순서대로 두고 0이나 음수도 그대로 표시해 주세요.",
     [["text", "품목"], ["num", "수량"], ["check", "출고"]], "table",
     [["테이프", 5, False], ["봉투", 2, True], ["테이프", 5, True], ["봉투", 7, False],
      ["상자", 10, False], ["테이프", 1, True], ["테이프", 1, True], ["상자", 3, True]],
     balances)


emit(10, "요즘 수면 시간을 매일 아침 분 단위로 한 번씩 적고 있어. 기록할 때마다 방금 적은 날까지 최근 3일의 수면 시간 합계를 분으로 알려 줘. 사흘이 안 됐으면 있는 기록만 모두 더해 줘.",
     [["num", "수면 시간(분)"]], "show",
     [[420], [360], [480], [420], [0], [330], [330], [505]],
     lambda rows: sum(minutes for minutes, in rows[-3:]))


def longest_run(rows):
    longest = current = 0
    for minutes, in rows:
        current = current + 1 if minutes >= 30 else 0
        longest = max(current, longest)
    return longest


emit(11, "하루도 빠짐없이 날짜 순서대로 기타 연습 시간을 분으로 하루치씩 남길래. 하루에 30분 이상 연습한 날이 가장 길게 이어진 게 며칠인지 입력할 때마다 갱신해 줘. 오늘 끊겨도 예전 최고 기록은 남아야 해.",
     [["num", "연습 시간(분)"]], "show",
     [[29], [30], [45], [0], [35], [30], [31], [29], [60]],
     longest_run)


def borrowed(rows):
    latest = {}
    for name, returned in rows:
        latest[name] = returned
    return [name for name, returned in latest.items() if not returned]


emit(12, "동아리 장비마다 고유한 이름이 있어요. 장비 이름을 적고 반납이면 체크, 대여면 빈칸으로 한 건씩 남길게요. 매번 장비별 마지막 기록만 보고 지금 대여 중인 장비 이름을 한 번씩 보여 주세요. 다시 빌려 가도 그 장비가 맨 처음 등록된 순서로 정렬해 주세요.",
     [["text", "장비 이름"], ["check", "반납"]], "list",
     [["삼각대", False], ["조명", False], ["삼각대", True], ["조명", True], ["마이크", False],
      ["조명", False], ["삼각대", False], ["삼각대", False], ["마이크", True]],
     borrowed)


def parking(rows):
    return sum(500 * ceil(max(0, minutes - 30) / 10) for minutes, in rows)


emit(13, "주차장에서 차가 한 대씩 나갈 때마다 총 주차 시간을 정수 분으로 적을게요. 각 차량은 처음 30분까지 무료이고 초과한 시간은 10분마다 500원씩, 10분이 안 되는 나머지도 500원을 받아요. 입력 직후 지금까지 모든 차에서 받은 요금 합계를 원으로 알고 싶어요.",
     [["num", "주차 시간(분)"]], "show",
     [[30], [31], [40], [41], [5], [90], [31], [0], [121]],
     parking)


def leaders(rows):
    best = {}
    for name, score in rows:
        best[name] = max(score, best.get(name, score))
    return sorted(best.items(), key=lambda pair: (-pair[1], pair[0]))[:3]


emit(14, "오락실 대회에서 한 판 끝날 때마다 참가자 이름과 점수를 넣을게. 같은 이름은 같은 사람이고 여러 번 도전하면 개인 최고 점수만 인정해. 매번 최고 점수가 높은 순으로 상위 세 명의 이름과 최고 점수를 표로 보여 줘. 동점이면 이름 가나다순이고 세 명 미만이면 전부 보여 줘.",
     [["text", "참가자 이름"], ["num", "점수"]], "table",
     [["지호", 70], ["은우", 80], ["가람", 70], ["나래", 70], ["은우", 60],
      ["지호", 90], ["다솜", 80], ["나래", 100], ["가람", 100]],
     leaders)


def stamps(rows):
    cups = Counter()
    for member, qty in rows:
        cups[member] += qty
    return sum(count // 5 for count in cups.values())


emit(15, "카페에서 결제할 때마다 회원 닉네임과 유료로 산 잔 수를 적으려고 해요. 각 회원은 0잔부터 시작해서 누적 5잔을 채울 때마다 쿠폰 한 장을 받아요. 남은 잔 수는 그 회원의 다음 결제에 이어지고 한 번에 여러 장도 가능해요. 매번 전 회원에게 지금까지 발급한 쿠폰 총 장수를 보여 주세요.",
     [["text", "회원 닉네임"], ["num", "유료 구매 잔 수"]], "show",
     [["여름", 3], ["나비", 2], ["여름", 2], ["초록", 12], ["나비", 2],
      ["초록", 3], ["여름", 11], ["나비", 1], ["여름", 4]],
     stamps)


def room_orders(rows):
    latest = {}
    for room, portions, cancelled in rows:
        latest[room] = 0 if cancelled else portions
    return [room for room in sorted(latest) if latest[room] >= 4]


emit(16, "펜션 조식 예약을 바꿀 때마다 객실 번호를 세 자리 문자로, 신청 인원은 정수로 넣고 취소면 체크할게요. 객실마다 가장 최근에 쓴 인원으로 덮어쓰고 취소에 체크하면 인원 값과 상관없이 예약을 지워 주세요. 취소 후 재신청도 가능해요. 기록할 때마다 현재 4인 이상 신청한 객실 번호만 중복 없이 오름차순으로 보고 싶어요.",
     [["text", "객실 번호"], ["num", "신청 인원"], ["check", "취소"]], "list",
     [["203", 3, False], ["301", 6, False], ["105", 4, False], ["203", 5, False],
      ["301", 6, True], ["105", 2, False], ["301", 4, False], ["203", 5, False], ["203", 0, True]],
     room_orders)
