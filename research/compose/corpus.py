"""Synthetic Korean source-span supervision. No prompts or targets read from disk.

python corpus.py emits training JSONL. --dev switches to independent sentence
frames and domain lists. Coordinates are Python Unicode offsets, [start, end).
"""
import argparse
import json
import random
import re
import sys
from collections import Counter

TAGS = set(
    "KEY NUM FLAG GROUP HIGH LOW MEAN SUM COUNT RAW DISTINCT MUL SUB ADD DIV "
    "NEG POS UPSERT GE GT LT LE CONST VALUE STEP RATIO PAIR DRAW TASK VOTE "
    "TIMER INTERVAL TEXT LOG QUIZ OTHER".split()
)
RESERVED = [set(x.split()) for x in ("GROUP HIGH", "GROUP NEG MEAN", "MUL LOW", "DISTINCT UPSERT")]
MARK = re.compile(r"\[([A-Z]+) ([^\[\]]+)\]|\((을|은|이|과|으로|이나|이랑)\)")
LIGHT = dict(을="를", 은="는", 이="가", 과="와", 으로="로", 이나="나", 이랑="랑")


def render(source, family):
    text, spans, end = "", [], 0
    for match in MARK.finditer(source):
        text += source[end:match.start()]
        tag, phrase, josa = match.groups()
        if tag:
            assert tag in TAGS and phrase.strip() == phrase
            spans.append([tag, len(text), len(text) + len(phrase)])
            text += phrase
        else:
            assert "가" <= text[-1] <= "힣", source
            coda = (ord(text[-1]) - ord("가")) % 28
            text += LIGHT[josa] if coda == 0 or (josa == "으로" and coda == 8) else josa
        end = match.end()
    text += source[end:]
    assert spans and not re.search(r"[\[\]()]", text) and "  " not in text, source
    return dict(text=text, spans=spans, family=family)


def corpus(dev=False):
    rng = random.Random(94507 if dev else 85241)
    rows, seen = [], {}
    pick = rng.choice

    def domain(train, held):
        return (held if dev else train).split()

    def frame(train, held):
        return pick((held if dev else train).split("|"))

    def add(group, s):
        row = render(s, group)
        tags = {entry[0] for entry in row["spans"]}
        if not dev and any(pair <= tags for pair in RESERVED):
            return
        old = seen.get(row["text"])
        if old is not None:
            assert old == row, row
            return
        seen[row["text"]] = row
        rows.append(row)

    def fill(group, n, k, sample):
        stop = len(rows) + (k if dev else n)
        for _ in range((stop-len(rows))*20):
            add(group, sample())
            if len(rows) == stop:
                return
        raise ValueError(f"too many collisions in {group}")

    def field(tag, name):
        return f"[{tag} {name}]"

    # Some nouns can be either the subject key or a measure in a different
    # frame. Value fields are kept independent of aggregation and comparisons.
    scenes = domain(
        "선수/기록 선수/득점 사람/소요시간 사람/비용 참가자/점수 회원/이용시간 기기/전력량 팀/점수 "
        "팀/판매량 학급/인원 학생/키 학생/점수 종목/거리 지점/매출 장소/기온 지점/고객수 매장/판매액 "
        "지역/강수량 지역/미세먼지 농장/수확량 거래처/금액 과목/점수 과목/공부시간 프로젝트/작업시간 "
        "품목/가격 제품/무게 노선/승객수 작업자/생산량 차종/연비 차량/주행거리 메뉴/주문량 달리기코스/시간 "
        "창고/수량 제품/단가 품종/크기 재료/중량 품목/개수 도시/온도 도시/지출 고객/구입액 부서/매출액 "
        "직원/실적 강좌/수강료 손님/결제액 반/인원 강사/수업시간 브랜드/가격 책/쪽수 가게/매상 식당/별점 "
        "수영장/수온 이름/몸무게 이름/횟수 날짜/지출 날짜/거리 요일/공부량 항목/금액 카테고리/지출 "
        "분류/건수 종류/길이 회사/비용 상품/재고 동네/월세 동물/사료량 동아리/회비 방/습도 구간/속도 "
        "층/전기료 시간대/유동인구 코스/고도 동료/기부금 주문자/주문금액 상점/단가",
        "사육장/먹이량 노점/수입 악기/연습량 선박/항해거리 진료과/대기시간 창구/접수량 산지/당도 "
        "화분/줄기길이 서점/정가 조원/회전수 타자/타점 기숙사/관리비 거래소/환율 실험군/압력 노래/재생수"
    )
    predicates = domain(
        "완료 확인 반납 성공 제출 참석 입금 결제 납부 발송 승인 수령 취소 처리 출석 배송 등록 통과 "
        "검수 구매 불참 결석 마감 판매 할인 반환 환불 야근 당첨 낙찰 연장 연체 출고 회수 고장 지각 우승",
        "대출 퇴실 재방문 이수 포기 합격 방문 접종 점검 복귀"
    )
    def scene():
        a, b = pick(scenes).split("/")
        return field("KEY",a),field("NUM",b)

    def group(k):
        return frame(
            "{k}[GROUP 별로]|{k}[GROUP 마다]|[GROUP 각] {k}의|{k}[GROUP 별]|{k} [GROUP 별로 따로]|"
            "{k} [GROUP 단위로]|{k}[GROUP 별로 나눠서]|같은 {k}[GROUP 끼리]|{k} [GROUP 각각의]",
            "{k}(을) [GROUP 기준으로 나눠] |{k}[GROUP 별로 각각]|{k}(이) 같으면 [GROUP 한데 모아]"
        ).strip().format(k=k)

    metrics = {
        "HIGH": ("최댓값 최고치 최고 최대 가장_높은_값 제일_높은_값 가장_큰_값 최고_기록 가장_많았던_값 "
                 "제일_큰_수치 제일_많은_것 최대치 가장_큰_수치 최대로_나온_값 최상의_기록",
                 "가장_컸던_수치 제일_큰_거 가장_많이_나온_값 최대_기록"),
        "LOW": ("최솟값 최저치 최저 최소 최소치 가장_작은_값 제일_낮은_값 제일_작은_수치 가장_낮은_수치 "
                "제일_적은_것 가장_적었던_값 가장_작은_기록",
                "가장_작았던_수치 최소_기록 제일_작은_거 제일_적었던_값"),
        "SUM": ("총합 합계 합산_결과 전체_합 누적치 다_더한_값 합한_값 전부_합친_값 누적_합계 "
                "합한_결과 누계 더한_결과 모두_더한_값 합산치",
                "다_합쳤을_때의_값 더한_수치 몽땅_합친_값 전부_더한_결과"),
        "MEAN": ("평균 평균값 평균치 회당_평균 한_번당_평균 한_건당_평균 산술평균 평균_기록값",
                 "한_건의_평균값 평균_수치 매회_평균값 평균_기록")
    }

    def metric(op=None):
        op = op or pick(list(metrics))
        return field(op, pick(domain(*metrics[op])).replace("_"," "))

    def summary():
        k,n = scene()
        m = metric()
        if rng.random() < .66:
            return frame(
                "{k}(이랑) {n} 적을게. {g} {m}(을) 보고 싶어|{g} {n} {m} 알려 줘|"
                "매번 {k}(과) {n}(을) 입력하면 {g} {m}(이) 궁금해요.|{n}(과) {k} 기록할 때마다 {g} {m} 좀 뽑아줘|"
                "{k}, {n} 기록하고 {g} {n}의 {m}만 보면 돼.|{g} {m} 좀 계산해 줘. {n}(을) 매일 적을 거야.|"
                "한 {k}(이) 여러 번 나올 수도 있어. {g} {n} {m} 알려줘.|"
                "{k}(은) 구분해야 하고 {n}(은) 매번 달라요. {g} {m} 구해 줄래요?|"
                "{k} 이름과 {n}(을) 쓸 테니 {g} {m}(을) 표시해 줘.",
                "{n}(은) 수시로 바뀌어. {g} {m} 알 수 있을까?|{m}(을) 계산해 보려고요. {g} {n}(을) 적을게요."
            ).format(k=k,n=n,m=m,g=group(k))
        return frame(
            "매번 {n}(을) 쓸게. {m} 구해줘|{n} {m} 좀|"
            "{n} 기록해 두고 지금까지의 {m}(을) 확인하고 싶어|{n}(을) 계속 입력할게. {m} 얼마야?|"
            "매일 {n} 적으면 {m} 바로 보여 줘.|{m}(이) 궁금해요. 매회 {n}만 넣을게요.|"
            "그날 {n}(을) 남겨서 {m}(이) 얼마나 되는지 알고 싶어|{k} 이름과 {n} 써 두고 전체 {m}만 보여줘.",
            "{n} 수치가 쌓이면 {m}(을) 같이 볼래요.|지금껏 적어 둔 {n}의 {m} 좀 알려줄래?"
        ).format(k=k,n=n,m=m)

    fill("summary", 1340, 45, summary)

    def purpose():
        k,n = scene()
        return frame(
            "{n} 잴 때마다 적어 두면 [SUM 총 얼마]야?|{n} 넣을 때마다 [SUM 전부 합쳐] 줘|"
            "{n} 매일 쓸 건데 {g} [SUM 얼마나 쌓였]는지 볼래|{n} 계속 기록해서 {g} [SUM 다 더해] 줘.|"
            "그날 {n}(을) 쌓아 보자. [MEAN 한 번에 보통 얼마나] 되는 걸까?|"
            "여러 번 잰 {n} 중에 {g} [HIGH 제일 높은 것]만 남겨줘|"
            "{g} {n}(을) [SUM 누적]하고 싶어|기록한 {n} 중 [LOW 제일 작은 것]만 확인할래|"
            "하루에 [MEAN 평균] 얼마나 되는지 보게 {n} 적는 거 만들어줘|{n} 매번 적고 [SUM 더해서] 보고 싶다",
            "{n} 쌓아 둘게. {g} [SUM 몽땅 더해] 볼 수 있을까?|{n} 가운데 [HIGH 최고로 나온 것]만 보자|"
            "{n}(을) 재서 입력할 때 [MEAN 평균]도 바로 뜨면 좋겠네"
        ).format(n=n,g=group(k))

    fill("implicit", 365, 12, purpose)
    if not dev:
        for name in ["거리", "비거리", "주행거리", "달린 거리", "던진 거리", "뛴 거리", "이동거리", "날아간 거리"]:
            for phrase in ["가장 멀리", "제일 멀리", "가장 멀리까지", "최대한 멀리"]:
                add("distance",f"[NUM {name}] 적어 두고 [HIGH {phrase}] 간 기록을 보고 싶어.")

    def predicate():
        f = pick(predicates)
        suffix = field("FLAG", f)
        result = frame(
            "{f}[POS 한 것만]|{f}[NEG 하지 않은 것만]|{f}[POS 한 경우만]|{f}[NEG 한 건 빼고]|"
            "{f}[POS 된 것만]|{f}[NEG 안 된 것만]|{f}[NEG 한 사람 제외하고]|{f}[POS 한 건만]|"
            "[NEG 아직] {f} [NEG 안 한] 것만|{f}[POS 에 체크된] 것만|{f}[NEG 표시 없는 것]만",
            "{f}[NEG 가 아닌 경우만]|{f}[POS 한 경우에 한해]|{f}[NEG 했다면 빼고]"
        ).replace("{f}[NEG 가 아닌 경우만]","{f}(이) [NEG 아닌 경우만]")
        return suffix,result.format(f=suffix)

    def flag():
        k,n=scene()
        f,c=predicate()
        return frame(
            "{k}(과) {f} 여부를 적고 {c} [COUNT 몇 명]인지 알고 싶다|"
            "{f} 여부, {n}(을) 입력할 테니 {c} {m}만 볼래|"
            "{k} 이름과 {n}(을) 적고 {f} 여부도 체크할게. {c} {g} {m} 보여줘.|"
            "{f} 여부 기록해서 {c} [COUNT 건수] 알려줘|"
            "{f} 여부에 따라 {c} [COUNT 몇 번]인지 알고 싶어|"
            "{k}(이랑) {f} 여부를 적을게요. {c} [DISTINCT 중복 없이] {k} 이름 보여줘요.|"
            "{k}(과) {f} 여부 넣으면 {c} {k} [RAW 목록] 필요해|"
            "{g} {c} [COUNT 횟수]를 셀래. {f} 여부를 직접 체크할 거야.|"
            "{k}의 [UPSERT 마지막] {f} 여부만 보고 {c} {k} [RAW 이름만] 보여줘.|"
            "{n}(과) {f} 여부를 입력하고 {c} [COUNT 몇 건]인지 표시해",
            "{n} 쓰고 {f} 여부도 붙일게. 그중 {c} {m} 보여 줘.|{k} 이름, {f} 여부를 받아서 {c} [COUNT 몇 건]인지 세자."
        ).format(k=k,n=n,g=group(k),f=f,c=c,m=metric())

    fill("flag", 710, 18, flag)

    def limits():
        k,n=scene()
        v=field("CONST",str(pick([0,1,3,5,8,9,15,18,20,30,40,50,60,70,75,80,90,100,150,200,500,1000,25000,1.5,36.5,-5] if not dev else [11,23,49,73,83,110,210,5550,2.7])))
        cond=frame("[GE 이상]|[GT 초과]|[LT 미만]|[LE 이하]|[LE 이내]|[GT 넘는]|[LT 보다 작은]|[GT 보다 큰]|[LE 넘지 않는]|[LT 안 되는]",
                   "[GE 이상]|[GT 보다 높은]|[LE 이하]|[LT 보다 낮은]")
        if cond.endswith(("상]","과]","만]","하]","내]")):
            cond+="인"
        c = v + " " + cond
        return frame(
            "{n}(을) 적고 {c} 건만 [COUNT 세어] 줘|{n}(이) {c} 경우만 {m} 보고 싶어.|"
            "{k} 이름과 {n} 기록해서 {n}(이) {c} {k} [RAW 명단] 보여 줘|"
            "{k}, {n} 입력한 뒤 {c} 것만 {g} [COUNT 건수]가 궁금해요|"
            "{n} 재서 저장할 건데 {c} 기록만 [SUM 더해] 줘|"
            "{g} {n}(이) {c} 것만 {m} 볼래|{c} 것만 [DISTINCT 한 번씩만] 나열해 줘. {k} 이름, {n} 입력할게.|"
            "매일 {n}(을) 적을 때 {c} 날이 [COUNT 며칠]인지 알려 줘.",
            "지금까지 입력한 {n} 중에 {c} 날만 [COUNT 몇 번]이지?|{n} 조사 좀 하게 {c} 건의 {m} 구해 줘."
        ).format(k=k,n=n,c=c,g=group(k),m=metric())

    fill("threshold",580,18,limits)
    binary = {
        "MUL": (
            "품목/단가/개수 상품/가격/수량 메뉴/한개가격/판매량 재료/그램당가격/무게 "
            "사람/시급/근무시간 제품/가로/세로 땅/너비/길이 물건/매입단가/수량 고객/시간당요금/시간 "
            "직원/일당/근무일수 회원/회당요금/방문횟수 부품/단가/주문량 작물/무게/킬로당단가",
            "그림/폭/높이 기사/기본시급/운전시간 지점/상자수/상자당가격",
            "곱해서|곱한 값으로|곱한 뒤|곱해|곱하고 나서", "곱한 다음|곱한 결과로"),
        "SUB": (
            "품목/매출/원가 상품/판매가/매입가 지점/수입/지출 팀/득점/실점 창고/입고량/출고량 "
            "고객/결제액/환불액 반/전체인원/결석자수 가게/매상/비용 직원/월급/세금 사람/목표/실적 "
            "회사/매출/지출 차종/정가/할인액 상품/가격/원가",
            "노점/판매대금/재료비 고객사/청구액/입금액 기숙사/관리비/할인금",
            "뺀 뒤|빼고|빼서|차감한 뒤|뺀 결과로", "덜어 내서|빼고 나서"),
        "ADD": (
            "직원/기본급/수당 제품/가격/배송비 사람/점심값/저녁값 학생/국어/수학 선수/전반점수/후반점수 "
            "손님/현금/카드결제액 노선/교통비/통행료 직원/일반근무/야근시간 항목/원금/이자",
            "가구/전기세/수도세 서점/책값/포장비 강연자/강연비/교통비",
            "더해서|더한 다음|더한 값으로|더하고|더한 뒤", "더한 결과로|더하고 나서"),
        "DIV": (
            "과목/총점/인원 팀/총액/인원 차량/거리/주유량 제품/가격/중량 종목/거리/시간 지점/매출/손님수 "
            "직원/합계/건수 아이/총시간/횟수 종목/총거리/시간",
            "도서/권당가격/쪽수 회사명/매출액/직원수 항공사/총거리/비행시간",
            "나눠서|나눈 값으로|나눈 뒤|나누고|나눠", "나누고 나서|나눈 결과로")
    }

    def formula(op):
        train,held,verbs,held_verbs=binary[op]
        a,b,c=pick(domain(train,held)).split("/")
        k,x,y=field("KEY",a),field("NUM",b),field("NUM",c)
        verb=field(op,frame(verbs,held_verbs))
        arithmetic={"MUL":f"{x}(과) {y}(을) {verb}", "SUB":f"{x}에서 {y}(을) {verb}",
                    "ADD":f"{x}에 {y}(을) {verb}", "DIV":f"{x}(을) {y}(으로) {verb}"}[op]
        return frame(
            "{a} {g} {m} 알려 줘|매번 {k}(과) {x}, {y} 입력할게. {a} {g} {m} 보여줘|"
            "건마다 {a} 전체 {m} 보고 싶어.|{k} 이름을 적고 {a} {g} {m} 같이 계산해 줘.|"
            "{x}(이랑) {y}(을) 적을게. 매번 {a} {m} 좀 내 줘|{g} {m}만 보자. 매회 {a} 계산하면 돼요.",
            "{g} {m} 바로 볼 수 있을까? {a} 계산하면 될 것 같아.|매번 {a} {m} 부탁해"
        ).format(a=arithmetic,k=k,x=x,y=y,m=metric(),g=group(k))

    for op in binary:
        fill(op.lower(), 230 if op in ("MUL","SUB") else 155, 8, lambda:formula(op))

    def names():
        k,n=scene()
        return frame(
            "{k} 이름 적을 때마다 [DISTINCT 중복 없이] 보여 줘|{k} 이름만 [RAW 목록]에 쭉 담아 줘|"
            "{k} 적으면 지금까지 [COUNT 몇 건]인지 궁금해요|{k}(이) 같으면 [UPSERT 최근] {n}만 남기고 {g} 보여줘|"
            "{g} [UPSERT 마지막] {n}만 표로 정리해줘|{k}(이랑) {n}(을) 입력할 거야. {g} [COUNT 몇 번]이나 입력했는지 알려 줘|"
            "{k}(과) {n} 기록할 때 {k}(이) 같으면 [UPSERT 새 값으로 교체]해 줘. 전체 {m} 궁금해.|"
            "적어 둔 {k} 이름이 같아도 [RAW 전부 나열]해 줘|{k}(이) 여러 번 나와도 [DISTINCT 한 번씩만] 보자",
            "{k} 명칭은 [DISTINCT 한 번만] 표시해 주세요|{k} 이름과 {n}(을) 넣으면 [UPSERT 제일 최근] 것만 {g} 표시해 줘|"
            "{k} 기록할 건데 [COUNT 총 몇 개]인지 알려줄래?"
        ).format(k=k,n=n,m=metric(),g=group(k))

    fill("items",330,14,names)
    if dev:
        for name in ("입단 희망자", "도시", "서적", "가수", "주문자", "응모자", "역 이름", "강의명"):
            add("raw",f"입력한 [KEY {name}](을) 빠짐없이 [RAW 순서대로 나열]해 줄래?")
            add("raw",f"[KEY {name}] 쓰면 [RAW 리스트]에 하나씩 쌓아 줘.")
        for i in range(5):
            k,n=scene()
            f=field("FLAG",predicates[i])
            add("composition",f"{k} 이름과 {n} 기록할 거야. {k}[GROUP 마다] [HIGH 최고로 높았던 값] 보여줄래?")
            add("composition",f"{k}[GROUP 별로] {f}한 건 [NEG 제외하고] {n} [MEAN 평균]을 표시해 줘.")
            add("composition",f"{k}마다 [UPSERT 제일 최근] {f} 여부를 보고 {f}[POS 한] 이름을 [DISTINCT 한 번만] 뽑아 줘.")
            add("composition",f"{k} 이름과 [NUM 수량], [NUM 단가] 기록해서 둘을 [MUL 곱한] 금액의 [LOW 최솟값]만 보여줘.")

    # Event constants, amounts for comparisons and literal timer settings
    # are deliberately different annotations even when the digits match.
    events=domain("출근할 운동할 전화할 결제할 판매할 입장할 주문할 배송할 물건을_팔 이길 퇴근할 성공할 "
                  "독서할 훈련할 연습할 등산할 지각할 방문할 재활용할 봉사할 산책할 기부할",
                  "수영할 복습할 출석할 자전거를_탈 설거지할")
    def event():
        e=pick(events).replace("_"," ")
        v=field("VALUE",str(pick([2,3,5,7,10,20,30,50,100,500,1000,1200,1500,2500,3000,4500,5000,7500,10000] if not dev else [11,23,83,950,1150,3650])))
        return frame(
            "{e} [STEP 때마다] {v}원씩 아껴. [SUM 총액]이 궁금해|{e} [STEP 때마다] {v}점씩 [SUM 누적]하고 싶어|"
            "한 번에 {v}원이야. {e} 때 [STEP 버튼 한 번]으로 [SUM 총액]에 반영해 줘|"
            "{e} 때 {v}원씩 쌓여. [STEP 한 번 누르면] 그만큼 [SUM 더해] 줘|"
            "내가 {e} [STEP 때마다] 딱 {v}분씩 걸려. [SUM 총 몇 분]인지 보고 싶어|"
            "{e} 때 [STEP 하나씩 올려] 볼래. 지금까지 [COUNT 몇 번] 했는지 표시해|"
            "{e} 때 [STEP 누를게]. [COUNT 횟수]만 보자|{e} 때 [STEP 카운터] 하나 필요해",
            "한 번에 {v}원으로 잡고 {e} 때 [STEP 한 번씩 누를게]. [SUM 합계]를 보고 싶어|"
            "{e} [STEP 때마다] {v}점 추가해서 [SUM 합산]해 주면 좋겠어"
        ).format(e=e,v=v)

    fill("event",390,13,event)
    def ratio():
        a,b=rng.sample(range(2,18) if not dev else range(18,35),2)
        name=pick(domain("빵 쿠키 케이크 죽 떡 샐러드 반죽 피자 국수 과자 파이 젤리 만두 카레 푸딩","스콘 라자냐 오믈렛 와플"))
        return frame(
            "{name} {a}인분 레시피를 {b}인분으로 바꾸려면 [RATIO 재료가 얼마나] 필요할까?|"
            "{name} {a}개 기준인데 {b}개 만들게 [RATIO 재료 비율] 맞춰줘|{name} 레시피 [RATIO 양 조절]할래|"
            "{name} {a}인분을 {b}인분으로 [RATIO 환산]해 줄래?|"
            "{name} {a}개 만들 때 기준으로 {b}개에 들어갈 [RATIO 재료의 양]은?",
            "{name} 원래 {a}인분인데 {b}인분만 할래. [RATIO 분량을 바꿔] 줘."
        ).format(a=a,b=b,name=name)
    fill("scale",220,8,ratio)
    contexts=domain("회사 학교 학급 동아리 모임 동호회 체육관 연습실 사무실 강의실 가게 수련회 축제 행사장 "
                    "친구들 모임방 카페 연구실 대회 수업 가족모임 작업실 행사 워크숍 파티 체육대회 회의 세미나",
                    "산악회 반상회 동문회 학원 소모임 독서회 동창회")
    intentions={
        "pair":("두 명씩 [PAIR 짝 지어] 줘|참가자들 [PAIR 팀으로 나눠] 줘|[PAIR 조 편성]이 필요해|"
                "사람들을 셋씩 [PAIR 한 조로] 묶어줘|[PAIR 파트너를 정해] 보자|[PAIR 두 편으로] 나눠 줄래|[PAIR 짝꿍] 정하기",
                "둘씩 [PAIR 짝을 맺어] 주면 좋겠어|[PAIR 팀 배정] 좀 하자"),
        "draw":("한 명 [DRAW 무작위로] 뽑아 줘|벌칙 받을 사람 [DRAW 뽑기]|발표자 [DRAW 추첨]해 줘|"
                "한 명만 [DRAW 골라] 줘|이름 넣고 [DRAW 랜덤]으로 뽑고 싶어|[DRAW 제비뽑기] 필요해|[DRAW 순서 섞어] 줘",
                "오늘 담당자 [DRAW 한 명 뽑아] 볼래|전체 이름으로 [DRAW 추첨] 한번 하자"),
        "task":("오늘 [TASK 할 일]을 정리할래|[TASK 체크리스트] 필요해|[TASK 준비물] 확인하고 싶어|"
                "챙긴 것만 [TASK 체크하고 지워] 줘|[TASK 할 일 목록] 만들어 줘|남은 [TASK 할 것] 적어 둘래|"
                "챙겨야 할 물건에 [TASK 체크 표시] 할 거야",
                "놓친 [TASK 준비물 목록] 보고 싶어|하루 [TASK 할일 관리] 좀 해 보자"),
        "vote":("안건별 [VOTE 투표] 할래|후보들 [VOTE 득표수] 볼 수 있게 해 줘|"
                "제일 인기 있는 걸 [VOTE 표로 뽑아] 보자|[VOTE 한 표씩] 받아서 세 줘|메뉴 [VOTE 찬반 투표]하자|"
                "후보마다 [VOTE 표를 모아] 줘",
                "후보별로 [VOTE 투표수] 집계해 줘|[VOTE 투표] 받을 수 있어?"),
        "other":("참석자들한테 [OTHER 메일 보내] 줘|[OTHER 실시간 영상]을 공유해 줘|[OTHER 사진]을 정리해서 보여 줘|"
                 "[OTHER 녹음]한 걸 문서로 만들어 줘|오시는 길 [OTHER 지도]가 필요해|날짜를 모두에게 [OTHER 문자로] 전송해 줘|"
                 "[OTHER 전화 걸어] 주면 좋겠어|[OTHER 채팅방] 열어 줘|[OTHER 카메라]로 확대해서 보고 싶어",
                 "[OTHER 영상 통화] 하고 싶다|[OTHER 마이크]로 소리 들려 줘")
    }
    for kind, options in intentions.items():
        def operation():
            name=pick(contexts)
            body=frame(*options)
            return frame("{name}에서 {body}|이번 {name} 때 {body}|{name} 사람들끼리 쓸 건데 {body}|{name}용으로 {body}",
                         "{name}에서 쓸 거야. {body}").format(name=name,body=body)
        fill(kind,260 if kind=="other" else 205,7,operation)

    def timer():
        name=pick(domain("독서 휴식 명상 빨래 운동 공부 연습 체조 산책 요리 훈련 정리 토론 작업 스트레칭 발표","청소 필사 면접 걷기 재활"))
        v=pick(range(1,31) if not dev else range(31,46))
        return frame(
            "{name}할 때 {v}분 [TIMER 타이머] 필요해|{name}할 건데 {v}분 [TIMER 재 줘]|"
            "{name}할게. {v}초 [TIMER 카운트다운] 해 줘|{v}분 [TIMER 타이머]를 [INTERVAL 계속 반복]해 줘|"
            "{name}하면서 쓸 {v}분 [INTERVAL 간격으로 반복]하는 [TIMER 타이머]|"
            "{name}할 때 {v}초[INTERVAL 마다] 알려줘|{v}분씩 [INTERVAL 자동 반복]되는 [TIMER 타이머]",
            "{name}하는 동안 {v}분만 [TIMER 시간 재] 줄래?|{v}분 [TIMER 타이머] [INTERVAL 반복해서] 쓸 거야"
        ).format(name=name,v=v)
    fill("timer",260,9,timer)
    def cards():
        pair=pick(domain("단어/뜻 한자/음 영어/해석 용어/설명 속담/의미 질문/정답 도시/나라 인물/업적 작품/작가 "
                       "원소/기호 표현/뜻 문제/답 지명/위치 공식/이름 작품/시대 약어/설명 어휘/예문 영단어/뜻",
                       "국기/국가 신조어/풀이 관용구/뜻 책명/지은이"))
        x,y=[field("TEXT",v) for v in pair.split("/")]
        return frame("{x}(이랑) {y} 적어 두고 [QUIZ 퀴즈] 풀래|{x} 보면 {y} 맞히게 [QUIZ 가려] 줘|"
                     "{x}(과) {y}(으)로 [QUIZ 암기 카드] 만들고 싶다|"
                     "{x} 먼저 보고 {y}(은) [QUIZ 뒤집어] 보자|{x} 보고 {y} [QUIZ 맞히기]를 할래|"
                     "{x} 앞면, {y} 뒷면으로 [QUIZ 낱말 카드]|{x}(과) {y} 쌍을 넣고 [QUIZ 복습]할래",
                     "{x}(을) 보면 {y} 떠올리는 [QUIZ 연습 카드]|{x} 보고 {y} [QUIZ 맞혀] 볼게").replace("(으)로","(으로)").format(x=x,y=y)
    fill("quiz",103,6,cards)
    def journal():
        x,y=pick(domain("음식/증상 장소/느낌 책/감상 영화/소감 식단/기분 상대방/대화 제목/내용 단어/의미 "
                        "상호/메뉴 손님/요청 날짜/상태 물건/보관장소 약/부작용 사건/메모 운동/후기 이름/특징 "
                        "거리명/인상 이름/선물 사람/취향 작업/문제점 현상/원인 꿈/해몽 일정/준비물",
                        "상황/감정 도서명/문장 활동/소감 식사/컨디션")).split("/")
        return frame("그날 {x}(과) {y}(을) [LOG 적어 둘래]|{x}, {y} 같이 [LOG 기록]해서 나중에 볼래|"
                     "{x}(이랑) {y}(을) [LOG 일지]로 남기고 싶어|{x}(과) {y} 한 줄씩 [LOG 저장]해 줘|"
                     "매일 {x}(이랑) {y}(을) [LOG 메모]할 거야|{x}(이랑) {y} 쌍으로 [LOG 기록장]을 만들래",
                     "{x} 옆에 {y}도 같이 [LOG 남겨] 줘|{x} 그리고 {y} 쓸 [LOG 수첩] 필요해"
                     ).format(x=field("TEXT",x),y=field("TEXT",y))
    fill("journal",118,6,journal)
    rng.shuffle(rows)
    return rows


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dev",action="store_true")
    parser.add_argument("--stats",action="store_true")
    args=parser.parse_args()
    data=corpus(args.dev)
    if args.stats:
        coverage=Counter(t for r in data for t,_,_ in r["spans"])
        assert set(coverage)==TAGS
        other={r["text"] for r in corpus(not args.dev)}
        assert not any(r["text"] in other for r in data)
        print(len(data),coverage,file=sys.stderr)
    for row in data:
        print(json.dumps(row,ensure_ascii=False,separators=(",",":")))
