"""Development-only Korean goal pairs. Run python dev_data.py > dev.jsonl.

The examples' formulas operate on the input tuples directly. A second, generic
interpreter checks the metadata at every prefix independently of those formulas.
Only the standard library is required.
"""

import json
import operator
from collections import Counter


def mean(values):
    return sum(values) / len(values) if values else 0


def latest(rows):
    # Replacing a record keeps its original position.
    return list({row[0]: row for row in rows}.values())


def by_key(reducer, items):
    groups = {}
    for key, value in items:
        groups.setdefault(key, []).append(value)
    return [[key, reducer(values)] for key, values in groups.items()]


def case(text, oracle, reduce, mapping="x", where="none", limit=0, write="append"):
    return text, oracle, dict(write=write, map=mapping, filter=where, limit=limit,
                              reduce=reduce)


def rows_for(plan, fields, inputs):
    """Generic check of the declared plan, separate from each case's formula."""
    active = []
    for row in inputs:
        if plan["write"] == "upsert":
            for i, old in enumerate(active):
                if old[0] == row[0]:
                    active[i] = row
                    break
            else:
                active.append(row)
        else:
            active.append(row)
    selected = []
    for row in active:
        key = row[0] if fields[0][0] == "text" else None
        nums = [v for (kind, _), v in zip(fields, row) if kind == "num"]
        x, y = (nums + [0, 0])[:2]
        value = {"x": lambda: x, "sub": lambda: x-y, "mul": lambda: x*y,
                 "add": lambda: x+y, "div": lambda: x/y,
                 "positiveDiff": lambda: max(0, x-y)}[plan["map"]]()
        pred = plan["filter"]
        if pred in ("yes", "no"):
            if row[-1] != (pred == "yes"):
                continue
        elif pred != "none" and not getattr(operator, pred)(value, plan["limit"]):
            continue
        selected.append((key, value))
    return selected


def verify(plan, fields, inputs):
    selected = rows_for(plan, fields, inputs)
    if plan["reduce"] == "raw":
        return [key for key, _ in selected]

    def aggregate(values):
        if not values:
            return 0
        return {"sum": sum, "mean": lambda seq: sum(seq)/len(seq), "count": len,
                "high": max, "low": min}[plan["reduce"]](values)

    if plan["group"]:
        return [[k, aggregate([v for s, v in selected if s == k])]
                for k in dict.fromkeys(s for s, _ in selected)]
    return aggregate([v for _, v in selected])


def family(plan):
    flags = (plan["map"] != "x", plan["group"], plan["filter"] != "none")
    if flags == (True, False, False):
        assert plan["reduce"] in ("mean", "low", "high")
        return "mapped aggregate"
    return {(False, True, True): "group with filter",
            (True, True, False): "mapped group",
            (True, False, True): "mapped filter"}[flags]


records = []


def pair(number, schema, output, rows, first, second):
    pid = f"D{number:02d}"
    fields = [field.split("/") for field in schema.split()]
    kinds = [kind for kind, _ in fields]
    assert kinds == (["text"] * kinds.count("text") + ["num"] * kinds.count("num")
                     + ["check"] * kinds.count("check"))
    assert kinds.count("text") <= 1 and kinds.count("num") <= 2 and kinds.count("check") <= 1
    assert 6 <= len(rows) <= 9
    if "text" in kinds:
        assert 1 < len({row[0] for row in rows}) < len(rows)
    for row in rows:
        assert len(row) == len(fields)
        assert all(type(v) is {"text": str, "num": int, "check": bool}[k]
                   for k, v in zip(kinds, row))
    for suffix, (text, oracle, plan) in zip("ab", (first, second)):
        plan["group"] = output == "table"
        assert (output == "list") == (plan["reduce"] == "raw")
        assert (plan["write"] == "upsert") <= ("text" in kinds)
        assert (plan["filter"] in ("yes", "no")) == ("check" in kinds)
        assert (plan["map"] != "x") == (kinds.count("num") == 2)
        assert family(plan)
        expected = []
        for n in range(1, len(rows) + 1):
            result = oracle(rows[:n])
            check = verify(plan, fields, rows[:n])
            assert result == check, (pid, suffix, n, result, check)
            expected.append(result)
        records.append(dict(id=pid + suffix, pair=pid, text=text, fields=fields,
                            output=output, rows=rows, expected=expected, plan=plan))
    left, right = records[-2:]
    assert left["expected"][-1] != right["expected"][-1], pid
    assert sum(left["plan"][k] != right["plan"][k] for k in left["plan"]) == 1, pid


# Group only the rows that qualify. The first matching row determines key order.
pair(1, "text/공연장 num/출연료 check/입금완료", "table",
     [("달홀", 120, False), ("봄터", 90, True), ("달홀", 80, True),
      ("봄터", 60, False), ("달홀", 50, True), ("별관", 100, False), ("봄터", 30, True)],
     case("공연 정산을 도와줘. 공연할 때마다 공연장과 출연료를 적고 입금 여부를 표시하면 이미 받은 출연료 합계를 공연장별로 보고 싶어.",
          lambda r: by_key(sum, ((k, x) for k, x, paid in r if paid)), "sum", where="yes"),
     case("공연 정산을 도와줘. 공연할 때마다 공연장과 출연료를 적고 입금 여부를 표시하면 아직 못 받은 출연료 합계를 공연장별로 보고 싶어.",
          lambda r: by_key(sum, ((k, x) for k, x, paid in r if not paid)), "sum", where="no"))

pair(2, "text/노선 num/지연시간", "table",
     [("가", 10), ("나", 12), ("가", 7), ("다", 10), ("나", 0), ("가", 17), ("나", 10)],
     case("통학버스 지각 현황을 살피고 싶어. 매번 노선과 지연 시간을 분 단위로 적으면 10분 이상 늦은 횟수를 노선별로 세어 줘.",
          lambda r: by_key(len, ((k, x) for k, x in r if x >= 10)), "count", where="ge", limit=10),
     case("통학버스 지각 현황을 살피고 싶어. 매번 노선과 지연 시간을 분 단위로 적으면 10분 넘게 늦은 횟수를 노선별로 세어 줘.",
          lambda r: by_key(len, ((k, x) for k, x in r if x > 10)), "count", where="gt", limit=10))

pair(3, "text/지점 num/대기시간", "table",
     [("서문", 35), ("남문", 30), ("서문", 12), ("본점", 30),
      ("남문", 18), ("서문", 30), ("남문", 24), ("본점", 50)],
     case("짧게 기다린 손님들의 경험을 비교하고 싶습니다. 지점과 대기 시간을 분으로 기록하면 30분 미만인 경우만 골라 지점별 평균 대기 시간을 보여 주세요.",
          lambda r: by_key(mean, ((k, x) for k, x in r if x < 30)), "mean", where="lt", limit=30),
     case("짧게 기다린 손님들의 경험을 비교하고 싶습니다. 지점과 대기 시간을 분으로 기록하면 30분 이하인 경우만 골라 지점별 평균 대기 시간을 보여 주세요.",
          lambda r: by_key(mean, ((k, x) for k, x in r if x <= 30)), "mean", where="le", limit=30))

pair(4, "text/선수 num/기록 check/공식경기", "table",
     [("준", 11, False), ("민", 14, True), ("준", 12, True), ("민", 13, True),
      ("준", 16, True), ("율", 15, False), ("민", 12, False)],
     case("수영 선수 기록을 관리하려 해. 선수 이름과 걸린 시간, 공식 경기 여부를 매번 남기고 공식 경기에서 가장 빠른 시간을 선수마다 보여 줘.",
          lambda r: by_key(min, ((k, x) for k, x, official in r if official)), "low", where="yes"),
     case("수영 선수 기록을 관리하려 해. 선수 이름과 걸린 시간, 공식 경기 여부를 매번 남기고 공식 경기에서 가장 느린 시간을 선수마다 보여 줘.",
          lambda r: by_key(max, ((k, x) for k, x, official in r if official)), "high", where="yes"))

pair(5, "text/품목 check/파손", "table",
     [("컵", False), ("접시", True), ("컵", True), ("컵", True),
      ("잔", False), ("접시", False), ("접시", True), ("컵", False)],
     case("택배 파손 내역을 정리하려고 해. 물건 하나마다 품목과 파손 여부를 남기면 파손된 물건이 품목별로 몇 개인지 알려 줘.",
          lambda r: by_key(len, ((k, b) for k, b in r if b)), "count", where="yes"),
     case("택배 파손 내역을 정리하려고 해. 물건 하나마다 품목과 파손 여부를 남기면 멀쩡한 물건이 품목별로 몇 개인지 알려 줘.",
          lambda r: by_key(len, ((k, b) for k, b in r if not b)), "count", where="no"))

pair(6, "text/부서 num/결제액", "table",
     [("개발", 50000), ("영업", 48000), ("개발", 65000), ("인사", 10000),
      ("영업", 70000), ("인사", 45000), ("개발", 55000)],
     case("큰 지출을 점검하고 싶어. 결제할 때마다 부서와 결제액을 적으면 건당 5만 원 이상인 결제만 모아 부서별 합계를 내 줘.",
          lambda r: by_key(sum, ((k, x) for k, x in r if x >= 50000)), "sum", where="ge", limit=50000),
     case("큰 지출을 점검하고 싶어. 결제할 때마다 부서와 결제액을 적으면 건당 5만 원 이상인 결제만 모아 부서별 평균을 내 줘.",
          lambda r: by_key(mean, ((k, x) for k, x in r if x >= 50000)), "mean", where="ge", limit=50000))

pair(7, "text/구역 num/소요시간 check/야간", "table",
     [("북", 35, True), ("동", 26, False), ("북", 13, False), ("동", 17, True),
      ("남", 45, True), ("북", 19, False), ("동", 28, False), ("북", 39, True)],
     case("배달 동선을 짜는 데 쓰려고 해. 배달마다 구역과 소요 시간, 야간 여부를 남기면 주간 배달의 최장 소요 시간을 구역별로 알려 줘.",
          lambda r: by_key(max, ((k, x) for k, x, night in r if not night)), "high", where="no"),
     case("배달 동선을 짜는 데 쓰려고 해. 배달마다 구역과 소요 시간, 야간 여부를 남기면 야간 배달의 최장 소요 시간을 구역별로 알려 줘.",
          lambda r: by_key(max, ((k, x) for k, x, night in r if night)), "high", where="yes"))


# Calculate each entry first, then aggregate by key.
pair(8, "text/작가 num/판매액 num/제작비", "table",
     [("진", 90, 80), ("유", 50, 70), ("진", 40, 60), ("유", 30, 30),
      ("진", 120, 30), ("솔", 0, 15), ("유", 85, 40)],
     case("공예전 수익을 정산하고 싶어. 작품마다 작가와 판매액, 제작비를 적으면 판매액에서 제작비를 뺀 금액을 적자도 그대로 반영해 작가별로 합산해 줘.",
          lambda r: by_key(sum, ((k, x-y) for k, x, y in r)), "sum", "sub"),
     case("공예전 수익을 정산하고 싶어. 작품마다 작가와 판매액, 제작비를 적으면 판매액에서 제작비를 뺀 금액을 적자 작품은 0원으로 쳐서 작가별로 합산해 줘.",
          lambda r: by_key(sum, ((k, max(x-y, 0)) for k, x, y in r)), "sum", "positiveDiff"))

pair(9, "text/차량 num/주행거리 num/사용연료", "table",
     [("가", 120, 10), ("나", 80, 8), ("가", 60, 4), ("가", 0, 5),
      ("나", 72, 6), ("다", 55, 5), ("나", 150, 10)],
     case("차량 연비를 비교하려고 해. 운행할 때마다 차량과 주행 거리, 사용한 연료량을 적을게. 각 운행의 리터당 주행 거리 중 차량별 평균을 알려 줘.",
          lambda r: by_key(mean, ((k, x/y) for k, x, y in r)), "mean", "div"),
     case("차량 연비를 비교하려고 해. 운행할 때마다 차량과 주행 거리, 사용한 연료량을 적을게. 각 운행의 리터당 주행 거리 중 차량별 최고치를 알려 줘.",
          lambda r: by_key(max, ((k, x/y) for k, x, y in r)), "high", "div"))

pair(10, "text/품목 num/단가 num/구매수량", "table",
     [("연필", 500, 2), ("수첩", 1800, 1), ("연필", 400, 5), ("자", 800, 1),
      ("수첩", 1600, 3), ("연필", 600, 4), ("수첩", 1900, 3)],
     case("문구 구입비를 정리하고 싶어요. 살 때마다 품목과 개당 가격, 구매 수량을 남기면 품목별로 지금까지 쓴 돈을 합산해 주세요.",
          lambda r: by_key(sum, ((k, x*y) for k, x, y in r)), "sum", "mul"),
     case("문구 구입비를 정리하고 싶어요. 살 때마다 품목과 개당 가격, 구매 수량을 남기면 품목별로 한 번 살 때 평균 얼마를 썼는지 알려 주세요.",
          lambda r: by_key(mean, ((k, x*y) for k, x, y in r)), "mean", "mul"))

pair(11, "text/역 num/승차인원 num/하차인원", "table",
     [("강변", 8, 4), ("중앙", 3, 9), ("강변", 0, 3), ("종점", 0, 10),
      ("중앙", 5, 5), ("강변", 4, 6), ("중앙", 11, 2)],
     case("버스 승하차 현황을 보려고 해. 정차할 때마다 역 이름과 탄 인원, 내린 인원을 기록하면 탄 인원에 내린 인원을 더한 값을 역별로 합산해 줘.",
          lambda r: by_key(sum, ((k, x+y) for k, x, y in r)), "sum", "add"),
     case("버스 승하차 현황을 보려고 해. 정차할 때마다 역 이름과 탄 인원, 내린 인원을 기록하면 탄 인원에서 내린 인원을 뺀 값을 역별로 합산해 줘.",
          lambda r: by_key(sum, ((k, x-y) for k, x, y in r)), "sum", "sub"))

pair(12, "text/재료 num/필요량 num/보유량", "table",
     [("버터", 50, 60), ("밀가루", 300, 220), ("버터", 80, 20),
      ("설탕", 100, 100), ("밀가루", 200, 90), ("버터", 50, 5), ("밀가루", 180, 200)],
     case("제빵 수업에 부족한 재료를 파악하고 싶어. 수업마다 재료명과 필요량, 보유량을 적고 남는 경우 부족량은 0으로 잡아. 재료별로 한 수업에 부족했던 최대량을 보여 줘.",
          lambda r: by_key(max, ((k, max(x-y, 0)) for k, x, y in r)), "high", "positiveDiff"),
     case("제빵 수업에 부족한 재료를 파악하고 싶어. 수업마다 재료명과 필요량, 보유량을 적고 남는 경우 부족량은 0으로 잡아. 재료별로 한 수업에 부족했던 평균량을 보여 줘.",
          lambda r: by_key(mean, ((k, max(x-y, 0)) for k, x, y in r)), "mean", "positiveDiff"))

pair(13, "text/숙소 num/숙박비 num/숙박일수", "table",
     [("별채", 24, 2), ("본관", 9, 1), ("별채", 30, 3), ("한옥", 52, 4),
      ("본관", 22, 2), ("별채", 45, 3), ("본관", 32, 4)],
     case("다음 여행 예산에 참고할 숙박비 기록장이 필요해. 예약마다 숙소 이름과 총 숙박비, 몇 박인지 적으면 숙소별로 가장 저렴했던 1박 요금을 보여 줘.",
          lambda r: by_key(min, ((k, x/y) for k, x, y in r)), "low", "div"),
     case("다음 여행 예산에 참고할 숙박비 기록장이 필요해. 예약마다 숙소 이름과 총 숙박비, 몇 박인지 적으면 숙소별로 가장 비쌌던 1박 요금을 보여 줘.",
          lambda r: by_key(max, ((k, x/y) for k, x, y in r)), "high", "div"))

pair(14, "text/반 num/필기점수 num/실기점수", "table",
     [("해", 35, 50), ("달", 20, 50), ("달", 42, 45), ("별", 50, 50),
      ("해", 45, 21), ("해", 50, 45), ("달", 30, 36)],
     case("반별 시험 성적을 비교할래. 학생마다 반과 필기 점수, 실기 점수를 적으면 두 시험을 합친 총점의 반별 평균을 알려 줘.",
          lambda r: by_key(mean, ((k, x+y) for k, x, y in r)), "mean", "add"),
     case("반별 시험 성적을 비교할래. 학생마다 반과 필기 점수, 실기 점수를 적으면 두 시험을 합친 총점의 반별 최저점을 알려 줘.",
          lambda r: by_key(min, ((k, x+y) for k, x, y in r)), "low", "add"))


# Compute the per-entry quantity and select by that quantity or by a flag.
pair(15, "text/학생 num/필기 num/면접", "list",
     [("준", 35, 40), ("미", 40, 40), ("빈", 50, 48), ("미", 45, 40),
      ("준", 45, 35), ("빈", 30, 30), ("수", 50, 30), ("미", 40, 48)],
     case("장학생 후보를 추리려 해. 학생 이름과 필기, 면접 점수를 적으면 각 학생의 최신 점수만 써서 두 점수의 합이 80점 이상인 학생 이름만 보여 줘.",
          lambda r: [k for k, x, y in latest(r) if x+y >= 80], "raw", "add", "ge", 80, "upsert"),
     case("장학생 후보를 추리려 해. 학생 이름과 필기, 면접 점수를 적으면 각 학생의 최신 점수만 써서 두 점수의 합이 80점을 넘는 학생 이름만 보여 줘.",
          lambda r: [k for k, x, y in latest(r) if x+y > 80], "raw", "add", "gt", 80, "upsert"))

pair(16, "text/상품 num/단가 num/수량 check/배송완료", "show",
     [("차", 3, 5, False), ("잼", 6, 2, True), ("차", 4, 3, True),
      ("꿀", 10, 5, False), ("잼", 7, 1, True), ("차", 5, 2, False)],
     case("주문 금액을 정산하고 싶어. 주문마다 상품명과 개당 가격, 수량, 배송 완료 여부를 남기면 배송을 마친 주문들의 총금액을 보여 줘.",
          lambda r: sum(x*y for _, x, y, done in r if done), "sum", "mul", "yes"),
     case("주문 금액을 정산하고 싶어. 주문마다 상품명과 개당 가격, 수량, 배송 완료 여부를 남기면 아직 배송을 마치지 않은 주문들의 총금액을 보여 줘.",
          lambda r: sum(x*y for _, x, y, done in r if not done), "sum", "mul", "no"))

pair(17, "text/지점 num/매출 num/비용", "show",
     [("산", 15, 15), ("강", 20, 24), ("들", 8, 1), ("산", 25, 15),
      ("강", 13, 13), ("들", 4, 8), ("숲", 0, 10)],
     case("적자 위험 지점 수를 확인하고 싶어. 지점명과 매출, 비용을 적고 지점마다 가장 최근 기록만 남겨 줘. 매출에서 비용을 뺀 값이 0 미만인 지점이 몇 곳이야?",
          lambda r: sum(x < y for _, x, y in latest(r)), "count", "sub", "lt", 0, "upsert"),
     case("적자 위험 지점 수를 확인하고 싶어. 지점명과 매출, 비용을 적고 지점마다 가장 최근 기록만 남겨 줘. 매출에서 비용을 뺀 값이 0 이하인 지점이 몇 곳이야?",
          lambda r: sum(x <= y for _, x, y in latest(r)), "count", "sub", "le", 0, "upsert"))

pair(18, "text/상점 num/총가격 num/무게", "list",
     [("장터", 9000, 3), ("농장", 5000, 2), ("마트", 12000, 3), ("장터", 7000, 2),
      ("농장", 9000, 3), ("마트", 5600, 2), ("시장", 15000, 5)],
     case("감자를 싸게 살 곳을 찾고 싶어. 상점 이름과 총가격, 무게를 킬로그램 단위로 적으면 상점별 최신 가격표만 보고 킬로그램당 3천 원 미만인 상점 이름만 뽑아 줘.",
          lambda r: [k for k, x, y in latest(r) if x < 3000*y], "raw", "div", "lt", 3000, "upsert"),
     case("감자를 싸게 살 곳을 찾고 싶어. 상점 이름과 총가격, 무게를 킬로그램 단위로 적으면 상점별 최신 가격표만 보고 킬로그램당 3천 원 이하인 상점 이름만 뽑아 줘.",
          lambda r: [k for k, x, y in latest(r) if x <= 3000*y], "raw", "div", "le", 3000, "upsert"))

pair(19, "text/회원 num/회비 num/납부액 check/면제", "show",
     [("우", 50, 0, True), ("현", 60, 10, False), ("준", 30, 40, False),
      ("우", 50, 15, False), ("현", 60, 60, False), ("솔", 50, 5, True), ("준", 40, 30, False)],
     case("동호회 회비 미납액을 보려고 해. 회원명과 회비, 납부액, 면제 여부를 적으면 회원마다 최신 내역만 남겨 줘. 더 낸 사람은 미납액이 0원이야. 면제받지 않은 회원들의 미납액 합계를 알려 줘.",
          lambda r: sum(max(0, x-y) for _, x, y, exempt in latest(r) if not exempt),
          "sum", "positiveDiff", "no", write="upsert"),
     case("동호회 회비 미납액을 보려고 해. 회원명과 회비, 납부액, 면제 여부를 적으면 회원마다 최신 내역만 남겨 줘. 더 낸 사람은 미납액이 0원이야. 면제받지 않은 회원들의 미납액 평균을 알려 줘.",
          lambda r: mean([max(0, x-y) for _, x, y, exempt in latest(r) if not exempt]),
          "mean", "positiveDiff", "no", write="upsert"))

pair(20, "text/고객 num/단가 num/수량", "list",
     [("현", 2000, 4), ("준", 5000, 2), ("현", 3000, 5), ("준", 1500, 8),
      ("나", 2500, 4), ("우", 1200, 5), ("현", 6000, 3)],
     case("사은품을 줄 주문을 찾고 있어. 주문마다 고객명, 단가, 수량을 적으면 주문 금액이 만 원 이상인 건의 고객명만 주문 순서대로 보여 줘. 같은 고객이 여러 번 사면 매번 표시해.",
          lambda r: [k for k, x, y in r if x*y >= 10000], "raw", "mul", "ge", 10000),
     case("사은품을 줄 주문을 찾고 있어. 주문마다 고객명, 단가, 수량을 적으면 주문 금액이 만 원을 넘는 건의 고객명만 주문 순서대로 보여 줘. 같은 고객이 여러 번 사면 매번 표시해.",
          lambda r: [k for k, x, y in r if x*y > 10000], "raw", "mul", "gt", 10000))

pair(21, "text/거래처 num/청구액 num/수금액", "show",
     [("한빛", 30, 10), ("미소", 50, 20), ("한빛", 20, 40), ("바다", 35, 25),
      ("한빛", 80, 30), ("미소", 40, 20), ("바다", 65, 0)],
     case("큰 외상부터 챙기려고 해. 거래마다 거래처와 청구액, 수금액을 만 원 단위로 적을게. 청구액에서 수금액을 뺀 잔액이 건당 20만 원 이상인 거래만 골라 잔액 합계를 보여 줘.",
          lambda r: sum(x-y for _, x, y in r if x-y >= 20), "sum", "sub", "ge", 20),
     case("큰 외상부터 챙기려고 해. 거래마다 거래처와 청구액, 수금액을 만 원 단위로 적을게. 청구액에서 수금액을 뺀 잔액이 건당 20만 원 이상인 거래만 골라 잔액 평균을 보여 줘.",
          lambda r: mean([x-y for _, x, y in r if x-y >= 20]), "mean", "sub", "ge", 20))


# Global, unfiltered summaries of quantities calculated per row.
pair(22, "text/여행지 num/교통비 num/숙박비", "show",
     [("전주", 40, 70), ("강릉", 45, 60), ("전주", 30, 90), ("춘천", 15, 0),
      ("춘천", 16, 70), ("전주", 60, 75), ("강릉", 38, 82)],
     case("여행 예산을 세우고 싶어. 다녀올 때마다 여행지와 교통비, 숙박비를 남기면 두 비용을 합쳐서 전체 여행 중 한 번에 가장 많이 쓴 금액을 알려 줘.",
          lambda r: max(x+y for _, x, y in r), "high", "add"),
     case("여행 예산을 세우고 싶어. 다녀올 때마다 여행지와 교통비, 숙박비를 남기면 두 비용을 합쳐서 전체 여행에서 한 번에 평균 얼마를 썼는지 알려 줘.",
          lambda r: mean([x+y for _, x, y in r]), "mean", "add"))

pair(23, "text/장터 num/판매액 num/경비", "show",
     [("중앙", 45, 50), ("북문", 80, 32), ("중앙", 45, 45), ("역전", 20, 40),
      ("북문", 100, 54), ("중앙", 80, 0), ("역전", 75, 56)],
     case("장터에 계속 나갈지 판단하고 싶어. 출점할 때마다 장터 이름과 판매액, 경비를 남길게. 판매액에서 경비를 뺀 순이익을 모든 출점 기록에 걸쳐 평균 내 줘.",
          lambda r: mean([x-y for _, x, y in r]), "mean", "sub"),
     case("장터에 계속 나갈지 판단하고 싶어. 출점할 때마다 장터 이름과 판매액, 경비를 남길게. 판매액에서 경비를 뺀 순이익 중 모든 출점 기록을 통틀어 가장 낮은 값을 보여 줘.",
          lambda r: min(x-y for _, x, y in r), "low", "sub"))

pair(24, "text/코스 num/소요시간 num/거리", "show",
     [("강변", 30, 5), ("공원", 21, 3), ("산길", 40, 5), ("공원", 25, 5),
      ("강변", 24, 4), ("산길", 54, 6), ("강변", 20, 5)],
     case("달리기 속도를 점검하고 싶어요. 매번 코스와 걸린 시간, 거리를 분과 킬로미터로 적으면 전체 기록 중 1킬로미터당 걸린 시간이 가장 짧았을 때 몇 분인지 알려 주세요.",
          lambda r: min(x/y for _, x, y in r), "low", "div"),
     case("달리기 속도를 점검하고 싶어요. 매번 코스와 걸린 시간, 거리를 분과 킬로미터로 적으면 전체 기록 중 1킬로미터당 걸린 시간이 가장 길었을 때 몇 분인지 알려 주세요.",
          lambda r: max(x/y for _, x, y in r), "high", "div"))

pair(25, "text/강좌 num/수강료 num/인원", "show",
     [("수채화", 8, 10), ("도예", 12, 6), ("수채화", 8, 4), ("원예", 10, 0),
      ("도예", 14, 6), ("원예", 10, 8), ("도예", 12, 5)],
     case("문화센터 강좌 수입이 궁금해. 강좌 이름과 1인당 수강료, 인원을 적고 같은 강좌는 새 정보로 바꿔 줘. 각 강좌의 수강료 수입을 계산해서 그중 가장 큰 금액을 알려 줘.",
          lambda r: max(x*y for _, x, y in latest(r)), "high", "mul", write="upsert"),
     case("문화센터 강좌 수입이 궁금해. 강좌 이름과 1인당 수강료, 인원을 적고 같은 강좌는 새 정보로 바꿔 줘. 각 강좌의 수강료 수입을 계산해서 강좌 하나당 평균 금액을 알려 줘.",
          lambda r: mean([x*y for _, x, y in latest(r)]), "mean", "mul", write="upsert"))

pair(26, "text/운동 num/목표시간 num/실제시간", "show",
     [("걷기", 45, 20), ("수영", 60, 65), ("걷기", 30, 30), ("자전거", 50, 42),
      ("수영", 40, 15), ("자전거", 30, 35), ("걷기", 60, 20)],
     case("운동 목표를 얼마나 놓치는지 알고 싶어. 매번 운동명과 목표 시간, 실제 시간을 적을게. 목표를 넘긴 날은 부족한 시간을 0분으로 잡고 전체 기록에서 한 번에 평균 몇 분이 부족했는지 보여 줘.",
          lambda r: mean([max(x-y, 0) for _, x, y in r]), "mean", "positiveDiff"),
     case("운동 목표를 얼마나 놓치는지 알고 싶어. 매번 운동명과 목표 시간, 실제 시간을 적을게. 목표를 넘긴 날은 부족한 시간을 0분으로 잡고 전체 기록에서 한 번에 최대 몇 분이 부족했는지 보여 줘.",
          lambda r: max(max(x-y, 0) for _, x, y in r), "high", "positiveDiff"))

pair(27, "text/식당 num/식비 num/인원", "show",
     [("뜰", 36000, 3), ("봄", 30000, 2), ("뜰", 20000, 2), ("솔", 96000, 6),
      ("봄", 60000, 5), ("솔", 54000, 3), ("뜰", 32000, 4)],
     case("회식 예산을 잡으려고 해. 식당 이름과 총 식비, 참석 인원을 기록하면 같은 식당의 기록도 매번 따로 남겨 줘. 남아 있는 각 기록의 1인당 식비를 구해서 그 값들의 평균을 보여 줘.",
          lambda r: mean([x/y for _, x, y in r]), "mean", "div"),
     case("회식 예산을 잡으려고 해. 식당 이름과 총 식비, 참석 인원을 기록하면 같은 식당은 가장 최근 기록만 남겨 줘. 남아 있는 각 기록의 1인당 식비를 구해서 그 값들의 평균을 보여 줘.",
          lambda r: mean([x/y for _, x, y in latest(r)]), "mean", "div", write="upsert"))

pair(28, "text/수업 num/여학생 num/남학생", "show",
     [("영어", 10, 8), ("미술", 4, 6), ("과학", 12, 11), ("미술", 9, 8),
      ("과학", 8, 6), ("영어", 11, 9), ("과학", 10, 9)],
     case("작은 교실을 배정하려고 해. 수업명과 여학생 수, 남학생 수를 적고 수업마다 최신 인원만 반영해 줘. 남녀를 합친 전체 인원이 가장 적은 수업은 몇 명인지 알려 줘.",
          lambda r: min(x+y for _, x, y in latest(r)), "low", "add", write="upsert"),
     case("작은 교실을 배정하려고 해. 수업명과 여학생 수, 남학생 수를 적고 수업마다 최신 인원만 반영해 줘. 남녀를 합친 전체 인원이 가장 많은 수업은 몇 명인지 알려 줘.",
          lambda r: max(x+y for _, x, y in latest(r)), "high", "add", write="upsert"))


if __name__ == "__main__":
    assert len(records) == len({r["id"] for r in records}) == len({r["text"] for r in records}) == 56
    assert set(Counter(family(r["plan"]) for r in records).values()) == {14}
    for record in records:
        print(json.dumps(record, ensure_ascii=False, allow_nan=False, separators=(",", ":")))
