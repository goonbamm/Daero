"""Emit Korean contrast pairs for elementary recording tasks as JSONL.

Both prompts in a pair share a schema and a stream of edits. The oracle
rebuilds each prefix from scratch, independently of the application runtime.
Run with python train_data.py > train.jsonl. No external data is read.
"""

import json
import random
from collections import Counter
from statistics import mean


# Each line gives the activity, key, example key values, measurement, checkbox
# and two natural Korean descriptions of passing/failing that check.
DOMAINS = """
택배 접수|배송지|인천 대전 광주|상자 수|배송 완료 여부|배송을 마친|아직 배송하지 않은
도서 대출|회원 이름|서진 수아 준호|대출 권수|반납 여부|반납한|아직 반납하지 않은
독서 모임|책 제목|소나기 광장 토지|읽은 쪽수|완독 여부|끝까지 읽은|아직 다 못 읽은
카페 주문|메뉴|라테 홍차 모카|주문 수량|결제 여부|결제를 마친|미결제 상태인
헬스장 운동|운동 종목|스쿼트 벤치프레스 턱걸이|반복 횟수|목표 달성 여부|목표를 달성한|목표를 못 채운
반려견 산책|강아지 이름|두부 호두 구름|산책 시간|목욕 여부|목욕을 시킨|목욕을 안 시킨
직원 근무|직원 이름|세연 재민 영수|초과 근무 시간|수당 지급 여부|수당을 지급한|수당을 아직 안 준
텃밭 수확|작물|상추 깻잎 오이|수확량|출하 여부|출하한|아직 출하하지 않은
과외 수업|과목|수학 영어 국어|풀이 문제 수|채점 여부|채점한|채점하지 않은
고객 상담|상담사|가영 태호 나리|통화 시간|해결 여부|문제를 해결한|미해결로 남은
수영 연습|영법|접영 평영 자유형|왕복 횟수|강습 여부|강습을 받은|강습 없이 연습한
악기 연습|악기|첼로 기타 피아노|연습 시간|녹음 여부|녹음을 한|녹음하지 않은
창고 입고|품목|장갑 수건 바구니|입고 수량|검수 여부|검수가 끝난|검수 전인
영화 관람|상영관|달빛관 별빛관 햇살관|관객 수|매진 여부|매진된|매진되지 않은
공연 예매|공연장|대극장 소극장 야외무대|예매 인원|발권 여부|표를 발권한|아직 발권하지 않은
동아리 활동|동아리 이름|사진반 밴드부 연극부|참석 인원|행사 지원 여부|행사를 지원한|행사를 지원하지 않은
학교 급식|학급|매화반 국화반 난초반|급식 인원|배식 완료 여부|배식을 끝낸|배식이 끝나지 않은
공방 수업|강좌명|도예 목공 재봉|신청 인원|개강 여부|개강한|개강하지 않은
차량 운행|운전자|민석 서준 지혜|주행 거리|주유 여부|주유한|주유하지 않은
주말 등산|산 이름|남산 북한산 계양산|등산 시간|정상 도착 여부|정상에 오른|정상에 오르지 못한
수면 관찰|가족 이름|소윤 호진 연우|수면 시간|숙면 여부|푹 잔|잠을 설친
물 마시기|참가자|현아 수진 유나|마신 잔 수|목표 달성 여부|목표를 채운|목표에 못 미친
지역 봉사|활동 장소|도서관 경로당 복지관|봉사 시간|인증 여부|인증받은|인증받지 않은
중고 거래|상품명|자전거 카메라 책상|문의 횟수|판매 완료 여부|판매가 끝난|아직 팔리지 않은
호텔 예약|객실 종류|싱글 트윈 더블|숙박 일수|입실 여부|입실한|아직 입실 안 한
장비 대여|장비명|드릴 삼각대 톱|대여 일수|회수 여부|회수한|회수하지 못한
식당 예약|예약자|다솜 시우 현수|예약 인원|방문 여부|방문한|방문하지 않은
빵집 생산|빵 종류|소보로 바게트 식빵|생산 개수|포장 여부|포장한|포장하지 않은
재활 운동|환자 이름|유라 도현 은재|운동 시간|통증 여부|통증이 있었던|통증이 없었던
연구실 실험|시료명|단풍 느티 은행|반응 시간|성공 여부|성공한|실패한
청소 당번|구역|복도 현관 창고|청소 시간|점검 여부|점검한|점검하지 않은
시설 수리|건물명|본관 별관 신관|작업 시간|수리 완료 여부|수리를 마친|수리가 덜 끝난
자전거 여행|경유지|양평 여주 충주|이동 거리|숙박 여부|숙박한|숙박하지 않은
보드게임 대회|팀명|파랑 노랑 초록|획득 점수|승리 여부|이긴|이기지 못한
사진 촬영|촬영 장소|공원 해변 골목|사진 장수|보정 여부|보정한|보정하지 않은
전시 관람|전시실|미래관 역사관 과학관|관람 시간|해설 신청 여부|해설을 신청한|해설을 신청하지 않은
합창단 연습|파트|소프라노 알토 테너|참석자 수|반주 여부|반주가 있었던|반주 없이 진행한
환경 정화|수거 장소|하천 호수 공원|쓰레기 무게|분리배출 여부|분리배출한|분리배출하지 않은
축구 경기|선수 이름|정원 지호 채민|슈팅 횟수|선발 여부|선발로 뛴|선발이 아니었던
어학 공부|언어|중국어 독일어 스페인어|암기한 단어 수|복습 여부|복습한|복습하지 않은
문서 번역|의뢰인|주연 영준 현진|번역 분량|납품 여부|납품을 마친|아직 납품하지 않은
수제품 주문|공방 이름|봄날 여름 가을|주문 개수|발송 여부|발송한|보내지 않은
영상 제작|채널명|모래 바다 파도|재생 시간|공개 여부|공개한|비공개인
정원 관리|화단 이름|장미 백합 국화|물의 양|비료 사용 여부|비료를 쓴|비료를 주지 않은
""".strip().splitlines()

# Same-unit measurements permit sums, signed differences or floored differences.
DIFFERENCES = """
가계부|수입|지출
매장 재고|입고량|출고량
학급 출결|정원|결석 인원
휴가 관리|배정 일수|사용 일수
사업 예산|책정 금액|집행 금액
이사 준비|준비한 상자 수|사용한 상자 수
포인트 관리|적립액|사용액
경기 분석|득점|실점
호텔 운영|객실 수|예약 객실 수
독서 계획|목표 쪽수|읽은 쪽수
작업 배정|배정 시간|실제 작업 시간
카페 마감|매출|원가
물류 정산|주문량|배송량
원고 교정|발견한 오류 수|고친 오류 수
공연장 관리|좌석 수|예매 수
자전거 훈련|계획 거리|실제 거리
저금통 관리|넣은 돈|꺼낸 돈
수공예 판매|판매 금액|재료비
자격증 공부|목표 점수|시험 점수
공동 구매|모금액|구입비
식재료 관리|준비한 무게|소비한 무게
주차장 운영|들어온 차량 수|나간 차량 수
온라인 모임|가입자 수|탈퇴자 수
책 정리|들인 권수|정리한 권수
""".strip().splitlines()

# The first measurement is interpreted either per unit or for the whole batch.
RATES = """
간식 주문|가격|수량
도시락 배달|금액|인원
공장 작업|작업량|작업 시간
과수원 수확|수확량|나무 수
강좌 신청|수강료|학생 수
택배 포장|무게|상자 수
차량 운행|주행 거리|운행 일수
회식 정산|식비|참석 인원
렌터카 대여|요금|대여 일수
카페 영업|판매액|영업일 수
공연 관람|관람료|관객 수
야영장 예약|이용료|텐트 수
책 인쇄|인쇄비|권수
화물 운송|운송비|차량 수
공동 주문|배송비|참여자 수
창고 임대|임대료|계약 기간
포인트 지급|포인트|구매 건수
저수지 관리|사용량|가구 수
캠핑 준비|물의 양|인원수
쿠키 만들기|밀가루 무게|반죽 개수
실내 공사|시공비|면적
동호회 운영|회비|회원 수
영상 편집|재생 시간|영상 개수
농장 관리|사료량|가축 수
""".strip().splitlines()


def reference(fields, rows, plan):
    """Interpret one complete prefix, preserving the first appearance of keys."""
    keyed = fields[0][0] == "text"
    num_count = sum(t == "num" for t, _ in fields)
    if plan["write"] == "upsert":
        rows = {r[0]: r for r in rows}.values()
    selected = []
    for row in rows:
        name = row[0] if keyed else None
        numbers = row[int(keyed):int(keyed) + num_count]
        x, y = (numbers + [0, 0])[:2]
        value = {
            "x": x, "sub": x - y, "add": x + y, "mul": x * y,
            "div": x / y if y else 0, "positiveDiff": max(0, x - y),
        }[plan["map"]]
        bound = plan["limit"]
        if {
            "none": True, "yes": row[-1] is True, "no": row[-1] is False,
            "gt": value > bound, "ge": value >= bound,
            "lt": value < bound, "le": value <= bound,
        }[plan["filter"]]:
            selected.append((name, value))

    op = plan["reduce"]
    if op == "distinct":
        return list(dict.fromkeys(name for name, _ in selected))
    if op == "raw":
        return [name for name, _ in selected]

    def aggregate(items):
        if not items:
            return 0
        return {"count": len, "mean": mean, "sum": sum,
                "high": max, "low": min}[op](items)

    if plan["group"]:
        buckets = {}
        for name, value in selected:
            buckets.setdefault(name, []).append(value)
        return [[name, aggregate(values)] for name, values in buckets.items()]
    return aggregate([value for _, value in selected])


def spec(reduce, *, group=False, write="append", test="none", limit=0, mapping="x"):
    return dict(write=write, map=mapping, filter=test, limit=limit, reduce=reduce, group=group)


def josa(noun, suffixes):
    """Pick a particle after a Hangul syllable or Arabic numeral."""
    final = (noun[-1] in "013678" if noun[-1].isdigit()
             else (ord(noun[-1]) - ord("가")) % 28 != 0)
    return noun + suffixes[0 if final else 1]


def obj(noun):
    return josa(noun, "을를")


def subj(noun):
    return josa(noun, "이가")


def inputs(fields):
    names = [name for _, name in fields]
    return " ".join([josa(name, "과와") for name in names[:-1]] + [names[-1]])


def ask(rng, context, fields):
    what = obj(inputs(fields))
    templates = [
        f"{context} 기록에서 {{}} 알고 싶어. 매번 {what} 적을게.",
        f"{context}용으로 {{}} 보여줘. 한 번에 {what} 넣을 거야.",
        f"{context} 기록을 볼 때 {{}} 확인하고 싶어요. {what} 입력할 때마다 갱신해 주세요.",
        f"{{}} 바로 볼 수 있는 {context} 앱이 필요해. 기록할 항목은 {inputs(fields)}.",
        f"{context} 일지에 {{}} 표시해 줘. 그때그때 {what} 남길게.",
        f"{{}} 확인하려고 {context} 기록을 남기려 해. 매번 {what} 받을 수 있게 해 줘.",
        f"{context} 장부에서 {{}} 보고 싶습니다. {what} 차례로 입력하겠습니다.",
        f"{context}용 앱에 {{}} 띄워 줘. 건마다 {what} 기록할게.",
    ]
    return rng.choice(templates).format


def statistic(op, x, style):
    return {
        "sum": [f"{x} 합계를", f"{obj(x)} 전부 더한 값을", f"누적 {obj(x)}",
                f"{x} 총합을", f"{obj(x)} 모두 합친 결과를"],
        "mean": [f"{x} 평균을", f"{obj(x)} 평균 낸 값을", f"평균 {obj(x)}",
                 f"{x} 평균치를", f"{x} 합계를 건수로 나눈 값을"],
        "high": [f"{x} 최댓값을", f"{x} 중 가장 큰 값을", f"최고 {obj(x)}",
                 f"{x} 최고치를", f"{subj(x)} 제일 클 때의 값을"],
        "low": [f"{x} 최솟값을", f"{x} 중 가장 작은 값을", f"최저 {obj(x)}",
                f"{x} 최저치를", f"{subj(x)} 제일 작을 때의 값을"],
        "count": ["기록 건수를", "몇 건인지", "총 건수를", "기록한 횟수를", "기록 수를"],
    }[op][style]


def condition(test, x, n, style):
    n = str(n)
    return {
        "gt": [f"{subj(x)} {n} 초과인", f"{subj(x)} {n}보다 큰",
               f"{subj(x)} {obj(n)} 넘는", f"{subj(x)} {n}보다 많은"],
        "ge": [f"{subj(x)} {n} 이상인", f"{subj(x)} {josa(n, '과와')} 같거나 큰",
               f"{subj(x)} 적어도 {josa(n, '은는')} 되는", f"{subj(x)} 최소 {n}인"],
        "lt": [f"{subj(x)} {n} 미만인", f"{subj(x)} {n}보다 작은",
               f"{subj(x)} {n}에 못 미치는", f"{subj(x)} {n}보다 적은"],
        "le": [f"{subj(x)} {n} 이하인", f"{subj(x)} {josa(n, '과와')} 같거나 작은",
               f"{subj(x)} {obj(n)} 넘지 않는", f"{subj(x)} 최대 {n}인"],
    }[test][style]


def elementary(rng, index, domain):
    context, key, samples, x, flag, yes, no = domain.split("|")
    k, v, b = ["text", key], ["num", x], ["check", flag]
    a1, a2, a3 = rng.sample(samples.split(), 3)
    n = rng.choice([2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 18, 20, 25, 30, 40, 50, 60, 75, 90, 100])
    streams = {
        "text": [a1, a2, a1, a2, a3, a2, a1, a3],
        "num": [n + 3, n - 1, n, 0, n + 1, n + 2, n, n + 2],
        "check": [False, True, True, False, True, False, True, True],
    }

    def pair(fields, left, right):
        render = ask(rng, context, fields)
        rows = list(map(list, zip(*(streams[t] for t, _ in fields))))
        return fields, rows, [(render(phrase), plan) for phrase, plan in (left, right)]

    def stat(op):
        return statistic(op, x, style)

    overall, grouped = rng.choice([
        ("전체 기록을 통틀어 ", f"{key}별로 "),
        ("전부 한데 모아서 ", f"같은 {key}끼리 묶어 "),
        ("전체를 기준으로 ", f"각 {key}에 대해 따로 "),
        ("모든 항목을 합쳐서 ", f"{key}마다 따로 "),
    ])
    for fields, group in (([v], False), ([k, v], True)):
        scope = grouped if group else ""
        for ops in (("sum", "mean"), ("high", "low")):
            style = rng.randrange(5)
            yield pair(fields, *((scope + stat(op), spec(op, group=group)) for op in ops))

    style = rng.randrange(5)
    op = ["sum", "mean", "high", "low"][index % 4]
    yield pair([k, v], (overall + stat(op), spec(op)), (grouped + stat(op), spec(op, group=True)))

    keep, replace = rng.choice([
        (f"{subj(key)} 같아도 매번 새로 추가해서 ", f"{subj(key)} 같으면 이전 값을 덮어써서 "),
        (f"같은 {key}의 기록도 모두 남겨서 ", f"같은 {key}의 기록은 마지막 것만 남겨서 "),
        (f"{subj(key)} 겹쳐도 한 건씩 쌓아서 ", f"{subj(key)} 겹치면 최신 기록으로 교체해서 "),
        (f"같은 {key}의 기록이 여럿이면 전부 반영해서 ", f"같은 {key}의 기록이 여럿이면 가장 최근 것만 반영해서 "),
    ])
    for fields, scope, op, group in (
        ([k, v], overall, op, False), ([k, v], grouped, "sum", True),
        ([k], overall, "count", False),
    ):
        style = rng.randrange(5)
        suffix = scope + stat(op)
        yield pair(fields, (keep + suffix, spec(op, group=group)),
                   (replace + suffix, spec(op, group=group, write="upsert")))

    style = rng.randrange(5)
    yield pair([k], (overall + stat("count"), spec("count")),
               (grouped + stat("count"), spec("count", group=True)))

    for j in range(2):
        distinct = [
            f"중복을 뺀 {key} 목록을", f"서로 다른 {obj(key)} 한 번씩만 나열한 목록을",
            f"같은 {josa(key, '은는')} 한 번만 적은 목록을", f"{obj(key)} 중복 없이 모은 목록을",
            f"지금까지 나온 {obj(key)} 하나씩만 남긴 목록을", f"{key} 목록에서 중복을 지운 결과를",
        ][(index + j * 3) % 6]
        count = [f"{subj(key)} 중복돼도 다 센 전체 건수를",
                 f"같은 {obj(key)} 여러 번 적으면 그만큼 늘어나는 기록 수를"][j]
        yield pair([k], (count, spec("count")), (distinct, spec("distinct")))

    def filtered(fields, tests, ops, describe):
        style = rng.randrange(5)
        listing = rng.choice([f"{key} 목록을", f"기록 순서대로 {obj(key)} 나열한 목록을",
                              f"중복도 그대로 살린 {key} 목록을", f"{obj(key)} 적은 순서대로 모은 목록을"])
        select = rng.choice([" 건만 골라 ", " 경우에 한해 ", " 항목만 추려 ", " 기록에 대해서만 "])
        requests = []
        for test, op in zip(tests, ops):
            phrase = describe(test) + select + (listing if op == "raw" else statistic(op, x, style))
            requests.append((phrase, spec(op, test=test, limit=n if b not in fields else 0)))
        return pair(fields, *requests)

    bounds = [("gt", "ge"), ("lt", "le"), ("gt", "le"), ("ge", "lt")]
    for j, op in enumerate(("sum", "count", "raw", "raw", None)):
        style = (index // 4 + j) % 4
        tests = bounds[(index + j) % 4]
        ops = (op, op)
        if op is None:
            bound = tests[(index // 4) % 2]
            tests = (bound, bound)
            ops = ("sum", "count")
        yield filtered([k, v] if op == "raw" else [v], tests, ops,
                       lambda t: condition(t, x, n, style))

    checks = [(yes, no), (f"{flag}에 체크한", f"{flag}에 체크하지 않은"),
              (f"{subj(flag)} ‘예’인", f"{subj(flag)} ‘아니요’인"),
              (f"{flag} 칸을 표시한", f"{flag} 칸을 비워 둔")]
    for j, (fields, op) in enumerate([([v, b], "sum"), ([b], "count"),
                                      ([k, b], "raw"), ([v, b], None)]):
        phrases = checks[(index // 4 + j) % len(checks)]
        tests = ("yes", "no") if op else (["yes", "no"][index % 2],) * 2
        yield filtered(fields, tests, (op, op) if op else ("sum", "count"),
                       lambda t: phrases[t == "no"])


def arithmetic(rng, index, domain, rate):
    context, x, y = domain.split("|")
    fields = [["num", x], ["num", y]]
    # Include negative differences, ties, non-integral quotients and zero divisors.
    rows = [[6, 3], [2, 5], [7, 7], [9, 0], [0, 3], [5, 2], [10, 4], [0, 0]]
    rng.shuffle(rows)
    for j in range(3):
        style = (index + 2 * j) % 6
        diff = [f"{x}에서 {obj(y)} 뺀 값", f"{x} 빼기 {y}", f"{x}에서 {obj(y)} 차감한 값",
                f"{x}에서 {obj(y)} 제하고 남는 값", f"{x}에서 {obj(y)} 빼서 구한 차이",
                f"{obj(x)} 기준으로 {obj(y)} 뺀 결과"][style]
        add = [f"{x}에 {obj(y)} 더한 값", f"{x} 더하기 {y}", f"{josa(x, '과와')} {obj(y)} 합한 값",
               f"{x}에 {obj(y)} 보탠 값", f"{josa(x, '과와')} {obj(y)} 더해서 구한 합",
               f"{obj(x)} 기준으로 {obj(y)} 더한 결과"][style]
        mul = [f"{x}에 {obj(y)} 곱한 값", f"{x} 곱하기 {y}", f"{josa(x, '과와')} {y}의 곱",
               f"{josa(x, '과와')} {obj(y)} 서로 곱한 값", f"{obj(x)} {y}만큼 곱한 결과",
               f"{x}에 {obj(y)} 곱해서 얻은 값"][style]
        div = [f"{obj(x)} {josa(y, ('으로', '로'))} 나눈 값", f"{x} 나누기 {y}",
               f"{y}에 대한 {x}의 비율", f"{obj(x)} {josa(y, ('으로', '로'))} 나눈 결과",
               f"{obj(x)} {josa(y, ('으로', '로'))} 나눈 값",
               f"{obj(x)} {josa(y, ('으로', '로'))} 나눠서 얻은 값"][style]
        render = ask(rng, context, fields)
        wrap = ["건마다 {}을 전부 더한 결과를",
                "건별로 계산한 ‘{}’의 합계를",
                "매번 {}을 누적한 결과를",
                "한 건씩 계산한 {}의 총합을",
                "항목마다 {}을 더한 누계를",
                "기록별 {}의 합계를"][style]
        # Attach particles to the final word of each expression.
        def mapped(phrase):
            return wrap.replace("{}을", obj(phrase)).replace("{}", phrase)

        if rate:
            clause = rng.choice([f" {subj(y)} 0인 건은 0으로 쳐 줘.",
                                 " 나눌 수 없는 경우는 0으로 계산해 줘.", ""])
            yield fields, rows, [(render(mapped(mul)), spec("sum", mapping="mul")),
                                 (render(mapped(div)) + clause, spec("sum", mapping="div"))]
        else:
            yield fields, rows, [(render(mapped(add)), spec("sum", mapping="add")),
                                 (render(mapped(diff)), spec("sum", mapping="sub"))]
            signed, floor = [
                ("음수도 그대로 더한", "음수는 0으로 바꿔 더한"),
                ("마이너스도 포함해 합산한", "마이너스는 빼고 합산한"),
                ("모두 누적한", "양수만 누적한"),
                ("부호 그대로 합친", "0보다 작으면 0으로 보고 합친"),
                ("음수까지 전부 더한", "양수일 때만 더한"),
                ("그대로 합산한", "음수가 나오면 0으로 처리해서 합산한"),
            ][style]
            yield fields, rows, [
                (render(f"매 건 {obj(diff)} {handling} 결과를"), spec("sum", mapping=op))
                for handling, op in [(signed, "sub"), (floor, "positiveDiff")]
            ]


def all_pairs():
    rng = random.Random(782023)
    for i, domain in enumerate(DOMAINS):
        yield from elementary(rng, i, domain)
    for rate, domains in ((False, DIFFERENCES), (True, RATES)):
        for i, domain in enumerate(domains):
            yield from arithmetic(rng, i, domain, rate)


def validate(example):
    fields, plan = example["fields"], example["plan"]
    types = [t for t, _ in fields]
    assert fields and all(label and label in example["text"] for _, label in fields)
    assert len(example["rows"]) == len(example["expected"]) >= 5
    for row in example["rows"]:
        assert len(row) == len(fields)
        for value, kind in zip(row, types):
            assert type(value) is {"text": str, "num": int, "check": bool}[kind] and value != ""
    if "text" in types:
        keys = [r[0] for r in example["rows"]]
        assert 1 < len(set(keys)) < len(keys)
    op, test = plan["reduce"], plan["filter"]
    if plan["map"] != "x":
        assert types == ["num", "num"] and plan == spec("sum", mapping=plan["map"])
    elif test != "none":
        assert not plan["group"] and plan["write"] == "append"
        assert op in ("raw", "sum", "count") and ("text" in types) == (op == "raw")
        if test in ("yes", "no"):
            assert types in {
                "sum": [["num", "check"]],
                "count": [["check"], ["num", "check"]],
                "raw": [["text", "check"]],
            }[op]
        else:
            assert types == (["text", "num"] if op == "raw" else ["num"])
            assert str(plan["limit"]) in example["text"]
            assert any(r[-1] == plan["limit"] for r in example["rows"])
    elif op == "distinct":
        assert types == ["text"] and plan == spec("distinct")
    else:
        assert types in (["text"], ["num"], ["text", "num"])
        assert op in ("count", "sum", "mean", "high", "low")
        if plan["group"] or plan["write"] == "upsert":
            assert types[0] == "text"


def generate():
    corpus = []
    for i, (fields, rows, requests) in enumerate(all_pairs(), 1):
        assert len(requests) == 2
        for text, plan in requests:
            op = plan["reduce"]
            output = "table" if plan["group"] else "list" if op in ("raw", "distinct") else "show"
            expected = [reference(fields, rows[:n], plan) for n in range(1, len(rows) + 1)]
            example = dict(id=f"T{len(corpus) + 1:04d}", pair=f"P{i:04d}", text=text,
                           fields=fields, output=output, rows=rows, expected=expected, plan=plan)
            validate(example)
            corpus.append(example)
        a, b = corpus[-2:]
        assert a["expected"] != b["expected"], (a["text"], b["text"])
        assert sum(a["plan"][k] != b["plan"][k] for k in a["plan"]) == 1
    duplicates = [s for s, count in Counter(e["text"] for e in corpus).items() if count > 1]
    assert not duplicates, duplicates[:5]
    assert 1600 <= len(corpus) <= 2500
    return corpus


if __name__ == "__main__":
    for item in generate():
        print(json.dumps(item, ensure_ascii=False, allow_nan=False, separators=(",", ":")))
