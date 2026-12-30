"""Deterministic Korean paraphrase supervision for a factored planner.

One object is an indivisible semantic family. The same concrete arguments
are verbalized four ways. Numeric arguments are recovered at inference, so
the labels here describe structure only. No files, prompts or models read.
"""
import argparse
from collections import Counter
import json
import random
import re
import sys
from unicodedata import normalize


def particle(word, closed, open_):
    # All interpolated nouns in these frames end in Hangul.
    assert "가" <= word[-1] <= "힣", word
    return word + (closed if (ord(word[-1]) - 44032) % 28 else open_)


def obj(w):
    return particle(w, "을", "를")


def topic(w):
    return particle(w, "은", "는")


def and_(w):
    return particle(w, "과", "와")


def subject(w):
    return particle(w, "이", "가")


def norm(text):
    return re.sub(r"[\W_]+", "", normalize("NFKC", text).lower())


def plan(mode="record", key="no", flag="no", write="append", map="x",
         where="any", reduce="sum", group="no", window="all"):
    return dict(mode=mode, key=key, flag=flag, write=write, map=map,
                where=where, reduce=reduce, group=group, window=window)


def excluded(p):
    return ((p["group"] == "yes" and p["flag"] == "negative" and p["reduce"] == "mean")
            or (p["map"] == "mul" and p["reduce"] == "high")
            or (p["write"] == "upsert" and p["reduce"] == "distinct"))


def families(dev):
    rng = random.Random(4140 + dev)
    rows = []
    seen = set()
    pick = rng.choice

    def words(a, b):
        return (b if dev else a).split()

    def fill(count, held, build):
        target = len(rows) + (held if dev else count)
        for _ in range((target - len(rows)) * 80):
            p, texts = build()
            if not dev and excluded(p):
                continue
            assert p["group"] != "yes" or p["key"] == "yes"
            assert p["write"] != "upsert" or p["key"] == "yes"
            assert len(texts) == 4 and all(t == t.strip() and "  " not in t for t in texts)
            forms = set(map(norm, texts))
            if len(forms) != 4 or forms & seen:
                continue
            seen.update(forms)
            rows.append(dict(id=("D" if dev else "T") + f"{len(rows)+1:04d}", texts=texts, plan=p))
            if len(rows) == target:
                return
        raise ValueError((build.__name__, len(rows), target))

    # Each row links a meaningful entity, numeric quantity and unit. No
    # interchangeable noun soup. Identifiers can have repeated observations.
    scenes = words(
        "운동선수/도약거리/cm 주자/달린거리/km 부서/출장비/원 학생/독서량/쪽 팀/득점/점 직원/판매액/원 "
        "과목/시험점수/점 요일/통근시간/분 장소/기온/도 종목/연습시간/분 동아리/참가인원/명 반/출석인원/명 "
        "제조사/납품수량/개 식당/대기시간/분 매장/매출/원 고객/결제금액/원 코스/완주시간/초 동네/월세/원 "
        "산지/수확량/kg 친구/보낸돈/원 버스노선/탑승객수/명 작업자/작업량/개 방/전력량/kWh "
        "차량/주행거리/km 구역/강수량/mm 상점/배송비/원 사람/기부금/원 재료/사용량/g 창고/입고량/개 "
        "공장/생산량/개 책/읽은분량/쪽 농장/사과수확량/kg 도서관/대출권수/권 메뉴/주문량/개 "
        "도시/방문객수/명 동물/먹이량/g 기기/가동시간/시간 강좌/등록인원/명 품목/구매량/개 "
        "계좌/입금액/원 카페/음료가격/원 선수/몸무게/kg 반려견/산책시간/분 운동/소모열량/kcal "
        "지점/예약건수/건 서버/응답시간/ms 강의실/습도/% 지출항목/금액/원 병원/진료비/원 "
        "작품/관람인원/명 가게/할인액/원 고객사/계약금/원 수강생/공부시간/분 프로젝트/투입시간/시간 "
        "팀원/근무시간/분 거래처/주문금액/원 계절/숙박비/원 컴퓨터/처리시간/초 기종/배터리용량/mAh "
        "댄서/공연시간/분 상대팀/실점/점 입장권종류/판매량/장 농구선수/자유투점수/점 신청자/회비/원 "
        "파트/연주시간/분 출판사/원고료/원 교실/청소시간/분 아기/수유량/ml 노선/지연시간/분 가수/재생횟수/회 "
        "채널/조회수/회 항구/풍속/m 정류장/승차인원/명 회원/참여시간/분 동호회/모금액/원 "
        "건물/난방비/원 환자/체온/도 빵집/폐기량/개 대회/기록/초 지역/미세먼지농도/점 "
        "곡/연습횟수/회 학년/응시자수/명 방번호/이용료/원 병동/방문자수/명 거래유형/수수료/원 "
        "구간/이동거리/m 배달원/배달건수/건 계절/물사용량/L 분류/가격/원 식단/단백질량/g "
        "차종/주유량/L 자전거/이동시간/분 공원/걸음수/걸음 아이/줄넘기횟수/회 가맹점/적립금/원",
        "온실/일조시간/분 수족관/수온/도 간식/탄수화물량/g 수종/성장량/mm 사육장/사료소비량/kg "
        "경기장/응원인원/명 발레단/리허설시간/분 기숙사/관리비/원 해역/어획량/kg 동물원/입장객수/명 "
        "채소/매입비/원 노점/당일수입/원 조원/실습시간/분 전시장/판매건수/건 보관함/보관료/원 "
        "열차/운행거리/km 정원/물준양/L 조리사/조리시간/분 동호인/주간훈련량/km")
    flags = words("검토완료 확인 승인 정산 확정 검수 결제 제출 공개 인증 처리완료 입금 마감 검증완료",
                  "승인완료 대조완료 취합완료 조사완료 확인완료")
    # Equivalent noun phrase descriptions, including an informal verbal cue.
    agg = {
        "sum": ("합계", "전부 더한 값", "다 합치면 얼마", "누적 합계", "총합"),
        "high": ("최댓값", "가장 큰 값", "제일 높았던 수치는 얼마", "최고 기록", "최대치"),
        "low": ("최솟값", "가장 작은 값", "제일 낮았던 수치는 얼마", "최저 기록", "최소치"),
        "mean": ("평균", "평균값", "한 번에 평균 얼마", "산술평균", "기록당 평균"),
        "count": ("건수", "횟수", "총 몇 건", "기록 개수", "해당 건수"),
    }

    def scene():
        return pick(scenes).split("/")

    def simple():
        k, v, _ = scene()
        r = pick(list(agg)[:4])
        a, b, c, d, e = agg[r]
        state = pick(["global", "by", "by", "named"])
        if state == "global":
            t = [f"{obj(v)} 입력할 때마다 {obj(a)} 계산해 줘.",
                 f"나 {v} 기록 중인데 지금까지 {c}야?",
                 f"매번 {v} 적고 {b} 볼래",
                 f"{v} {d} 좀 알고 싶다"] if not dev else [
                f"그간 기록한 {v} 가지고 {obj(e)} 보려 해",
                f"{v} 쌓을게. {subject(b)} 궁금하네요",
                f"{v} 쓰면 {a} 나오게 해 줘",
                f"{obj(v)} 계속 잴 건데 {c}쯤 돼?"]
        elif state == "named":
            t = [f"{and_(k)} {obj(v)} 넣으면 전체 {obj(a)} 알려 줘.",
                 f"{k} 이름도 쓸 건데 {topic(v)} 통틀어서 {c}야?",
                 f"{k}, {v} 기록하고 구분 없이 {b} 보고 싶어",
                 f"{k} 이름 붙여서 {obj(v)} 모을게. 전체 {d} 좀"] if not dev else [
                f"{k} 이름은 적어 두되 {v} 전체의 {e}만 확인하고 싶어",
                f"{k}하고 {v} 받을 거예요. 다 같이 놓고 {c}죠?",
                f"{k} 이름과 {v} 따로 적고, 전체에서 {b} 부탁해",
                f"모든 {k} 통틀어 {v} {a} 보려고. 이름도 같이 쓸게"]
        else:
            t = [f"{and_(k)} {obj(v)} 매번 적을게. {k}별 {obj(a)} 보여 줘.",
                 f"같은 {k}끼리 묶어서 {v} {b} 보고 싶어",
                 f"{k}마다 {obj(v)} 기록하면 {c}인지 따로 알 수 있나?",
                 f"{k}별로 {v} {d} 좀"] if not dev else [
                f"{k} 단위로 나눠서 {v} {obj(e)} 알 수 있을까요?",
                f"각 {k}의 {v} {a} 한눈에 보여줘",
                f"{subject(k)} 같으면 모아서 {v} {c}인지 볼래",
                f"{obj(v)} 계속 받아 {k}별로 각각 {obj(b)} 보고 싶다"]
        return plan(key="no" if state=="global" else "yes", group="yes" if state=="by" else "no", reduce=r), t

    fill(440, 21, simple)

    def checked():
        k, v, _ = scene()
        f = pick(flags)
        group = pick(["yes", "no"])
        flag = pick(["yes", "negative"])
        r = pick(list(agg))
        if dev and rng.random()<.3:
            group, flag, r = "yes", "negative", "mean"
        key = "yes" if group=="yes" or pick([0,1]) else "no"
        names = ([k] if key=="yes" else []) + ([v] if r!="count" else [])
        cols = ", ".join(names+[f+" 여부"])
        alt = ("하고 ".join(names)+"도 쓰고 " if names else "")
        a,b,c,d,e = agg[r]
        h = [f"{k}별로 ",f"{k}마다 ",f"같은 {k}끼리 ",f"{k}별 "] if group=="yes" else ["전체 ","","",""]
        keep = ([f"{f}한 건만",f"{f}한 것만 골라",f"{f}된 기록만",f"{f} 표시한 것만"]
                if flag=="yes" else
                [f"{f} 안 한 건만",f"{f}한 건 빼고",f"{f}되지 않은 기록만",f"{f} 표시 없는 것만"])
        t = [f"{obj(cols)} 입력할게. {keep[0]} {h[0]}{a} 보여 줘.",
             f"{alt}{f} 체크할래. {h[1]}{keep[1]} {c}야?",
             f"{cols} 기록 중이야. {h[2]}{keep[2]} {obj(b)} 볼 수 있을까?",
             f"{keep[3]} {h[3]}{d} 필요해. {cols} 적을게"] if not dev else [
                f"{cols} 받아서 {h[0]}{keep[3]} {e} 내 줘",
                f"{h[1]}{keep[2]} {a} 알고 싶어. {obj(cols)} 남길래",
                f"{cols} 쓸게요. {keep[0]} 남기면 {h[2]}{c}인가요?",
                f"{alt}{f} 여부 체크해서 {keep[1]} {h[3]}{b} 알려줘"]
        return plan(key=key,flag=flag,reduce=r,group=group),t

    fill(270, 17, checked)

    def limit():
        k,v,u = scene()
        amount=pick([2,5,7,10,15,20,30,40,50,60,80,90,100,120,180,250,500] if not dev else [11,27,43,65,84])
        threshold=str(amount*(1000 if u=="원" else 1))+u
        op=pick(["ge","gt","le","lt"])
        cues={
            "ge":["이상인"," 이상이 되는","부터 해당하는","보다 작지 않은"],
            "gt":[" 초과인"," 넘는","보다 큰","를 초과하는"],
            "le":[" 이하인"," 이하에 해당하는"," 넘지 않는","보다 크지 않은"],
            "lt":[" 미만인","보다 작은"," 안 되는","보다 낮은"]
        }[op]
        if op=="gt": cues[-1]=" 초과인"
        r=pick(["count","count","sum","mean","high","low"])
        g=pick(["yes","no"])
        col=f"{k} 이름과 {v}" if g=="yes" else v
        h=[f"{k}별 ",f"{k}마다 ",f"{k}별로 ",f"같은 {k}끼리 "] if g=="yes" else [""]*4
        a,b,c,d,e=agg[r]
        q=[threshold+cue for cue in cues]
        t=[f"{obj(col)} 기록할게. {q[0]} 것만 {h[0]}{a} 알려 줘.",
           f"{col} 적고 {h[1]}{q[1]} 기록은 {c}인지 알고 싶어",
           f"{h[2]}{q[2]} 건만 골라서 {b} 좀. {obj(col)} 입력해 둘 거야",
           f"{col} 쭉 모으면서 {q[3]} 수치만 {h[3]}{d} 볼래"] if not dev else [
              f"{col} 받는다면 {h[1]}{q[0]} 행의 {subject(e)} 궁금해",
              f"{q[1]} 것만 {h[2]}{a} 내줘요. {col} 써넣을게요",
              f"{col} 재면서 {h[0]}{q[3]} 기록만 {c}인지 보자",
              f"{obj(col)} 쓸 테니까 {h[3]}{q[0]} 경우의 {b} 표시해 줘"]
        return plan(key=g,group=g,reduce=r,where=op),t
    fill(305,14,limit)

    def window():
        _,v,_=scene()
        n=pick([2,3,4,5,6])
        r=pick(list(agg)[:4])
        a,b,c,d,e=agg[r]
        t=[f"{v} 입력할 때마다 최근 {n}건의 {obj(a)} 보여 줘.",
           f"마지막 {n}번에 기록한 {v} 가지고 {obj(b)} 보고 싶어",
           f"{v} 적을게. 최신 {n}개만 보면 {c}야?",
           f"가장 최근 {n}회 {v} {d}만 볼래"] if not dev else [
              f"{v} 재서 쓸 건데 뒤에서 {n}개만 가지고 {e} 가능해?",
              f"지금까지 기록한 {v} 마지막 {n}건만 {a} 내주세요",
              f"{v} 계속 적으면서 최근 {n}회만 추려 {b} 확인할게",
              f"{v} 막판 {n}번 기록으론 {c}인지 궁금해"]
        return plan(reduce=r,window="last"), t
    fill(130,6,window)

    formulas={
        "mul":words(
            "직원/시급/근무시간/급여 주문자/단가/수량/주문액 품목/개당가격/개수/판매금액 "
            "도형/가로/세로/넓이 화가/액자너비/액자높이/면적 품종/상자수/상자당무게/중량 "
            "고객/한장가격/장수/입장료 지점/한권가격/책권수/도서매출 기기/소비전력/사용시간/전력량 "
            "매장/한봉지가격/봉지수/판매액 직종/하루일당/근무일수/노임 장소/시간당대관료/대여시간/대관비",
            "축제/인당입장료/관객수/입장수입 밭/가로길이/세로길이/면적 노점/개당원가/생산개수/생산비"),
        "sub":words(
            "상점/매출액/비용/순이익 품목/판매가/원가/마진 팀/득점/실점/득실차 "
            "회원/입금액/출금액/순입금액 기기/목표량/생산량/목표대비부족분 가족/수입/지출/수지차 "
            "창고/입고량/출고량/순증가량 조/가점/감점/실제점수 항목/예산/지출/잔액 "
            "행사/모금액/운영비/남은금액 가게/매상/재료비/차액 부서/배정액/사용액/잔여액",
            "식당/매출/경비/수익 지갑/충전액/결제액/순충전액 체험관/수익금/진행비/차액"),
        "add":words(
            "학생/필기점수/실기점수/총점 지점/오전매출/오후매출/하루매출 직원/기본급/수당/급여 "
            "반/남학생수/여학생수/학생수 가게/카드매출/현금매출/매출액 팀/전반점수/후반점수/득점 "
            "메뉴/재료비/인건비/원가 사람/점심값/저녁값/식비 거래처/물건값/배송비/구매비 "
            "파트/기본비/추가비/부담액 장소/준비시간/진행시간/소요시간 차종/기름값/주차비/운행비",
            "조원/발표점수/보고서점수/성적 축제/성인수/아동수/관람인원 제작사/광고비/홍보비/총비용"),
        "div":words(
            "차량/주행거리/주유량/연비 선수/거리/시간/속력 매장/매출/방문자수/객단가 "
            "식당/식비/인원수/인당식비 팀/작업량/작업시간/시간당작업량 상품/구입액/구입량/단가 "
            "항목/총비용/인원/개인부담액 자전거/이동거리/소요시간/속도 강좌/수강료/수업횟수/회당가격 "
            "작업자/생산량/작업일수/일당생산량 도시/인구/면적/인구밀도 업체/받은돈/근무시간/시간당수입",
            "열차/운행거리/운행시간/평균속력 숙소/숙박비/숙박일수/하루요금 조리사/재료비/인분수/인당원가")
    }

    def arithmetic():
        op=pick(list(formulas))
        r=pick(list(agg)[:4])
        if dev and rng.random()<.29:
            op, r="mul", "high"
        k,x,y,m=pick(formulas[op]).split("/")
        expr={
            "mul": [f"{and_(x)} {obj(y)} 곱한",f"{x} 곱하기 {y}", f"{x}×{y}"],
            "sub": [f"{x}에서 {obj(y)} 뺀",f"{x} 빼기 {y}", f"{x}-{y}"],
            "add": [f"{and_(x)} {obj(y)} 더한",f"{x} 더하기 {y}", f"{x}+{y}"],
            "div": [f"{obj(x)} {y} 값으로 나눈",f"{x} 나누기 {y}", f"{x}/{y}"]
        }[op]
        g=pick(["yes","no"])
        col=(f"{k} 이름, " if g=="yes" else "")+f"{x}, {y}"
        h=[f"{k}별 ",f"{k}마다 ",f"{k}별로 ",f"같은 {k}끼리 "] if g=="yes" else [""]*4
        a,b,c,d,e=agg[r]
        # Compute the row expression before reducing; division is a per-row ratio.
        t=[f"{col} 기록하고 매번 {expr[0]} 값의 {h[0]}{obj(a)} 볼래",
           f"{h[1]}{m} {b}만 보자. 한 건씩 {expr[1]} 방식으로 계산할게",
           f"한 줄에 {col} 입력하면 각 줄의 {expr[2]} 값이 {h[2]}{c}야?",
           f"{h[3]}매회 {expr[0]} {m}의 {d} 좀 알려줘"] if not dev else [
            f"기록마다 {expr[0]} 값을 모아서 {h[2]}{e} 볼 수 있을까요?",
            f"{h[1]}건당 {m}의 {a} 확인하고 싶어. 매번 {expr[1]} 방식이야",
            f"{col} 쓸게. 건별로 {expr[0]} 결과 중 {h[0]}{b}만 남겨줘",
            f"{h[3]}{m} 계산을 매번 {expr[2]} 식으로 해서 {d} 구해 줘"]
        return plan(key=g,group=g,map=op,reduce=r), t
    fill(295,17,arithmetic)

    def names():
        k=pick(words("학생 회원 참가자 손님 수강생 운동선수 지원자 친구 동료 신청자 고객 팀원 강사 업체 지점 봉사자 "
                     "배달원 강연자 작가 교사 점주 연주자 거래처 가게 조장 후보 직원 학부모 구매자 관객 입주자",
                     "독자 출연자 체험자 대표자 신입생 훈련생"))
        f=pick(words("등록 출석 회비납부 신청 승인 입금 과제제출 결제 예약 참여 응답 수령 반납 서명 정산 확인",
                     "체험완료 수강신청 답변 점검"))
        r=pick(["raw","distinct"])
        latest=pick([True,False])
        if dev and rng.random()<.4:
            latest,r=True,"distinct"
        if latest and not dev:
            r="raw"
        flag=pick(["yes","negative"])
        good=(f"{f}한",f"{f}된") if flag=="yes" else (f"{f} 안 한",f"{f}하지 않은")
        unique = [
            "중복 없이", "한 번씩만", "같은 이름은 한 번만", "겹치지 않게"
        ] if r=="distinct" else ["중복도 그대로", "반복되면 반복된 대로", "한 건에 한 줄씩", "중복 포함"]
        if latest:
            unique=[""]*4 if r=="raw" else unique
            change=["같은 이름은 마지막 상태만 보고", "이름이 같으면 새 값으로 바꿔서",
                    "이름별 최신 기록 기준으로", "같은 이름은 덮어쓰고"]
        else:
            change=["매번 추가해서", "기록을 계속 쌓아서", "입력한 전부를 기준으로", "건마다 저장하고"]
        def condition(i):
            return (change[i]+" "+unique[i]).rstrip()
        t=[f"{k} 이름과 {f} 여부를 적을게. {condition(0)} {good[0]} 명단 보여 줘.",
           f"{subject(k)} {f}했는지 체크할래. {condition(1)} {good[1]} 사람 이름만 모아 줘",
           f"{condition(2)} {good[0]} {k} 이름을 보고 싶어. 이름과 {f} 여부 입력할게.",
           f"{k} 이름, {f} 여부 기록할 거야. {condition(3)} {good[1]} 쪽만 목록으로 보여 줘"] if not dev else [
            f"{k} 명단에 {f} 여부도 넣을게요. {condition(2)} {good[1]} 쪽 이름만 주세요",
            f"{k} 이름과 {f} 여부 입력할 때 {condition(3)} {good[0]} 이름 목록이 필요해",
            f"{k}의 {f} 여부 체크 후 {condition(1)} {good[0]} 명단을 추려 보자",
            f"{condition(0)} {good[1]} {k}만 이름이 보이게 {f} 여부 적어 놓을래"]
        return plan(key="yes",flag=flag,reduce=r,write="upsert" if latest else "append"), t
    fill(180,11,names)

    def refresh():
        k,v,_=scene()
        r=pick(list(agg)[:4])
        a,b,c,d,e=agg[r]
        t=[f"{and_(k)} {obj(v)} 적고 같은 {topic(k)} 최신 값으로 바꿔서 전체 {a} 내 줘.",
           f"{k}마다 마지막으로 적은 {v}만 모으면 {c}야?",
           f"{v} {obj(b)} 알려줘. {subject(k)} 같으면 새 값으로 덮어써",
           f"각 {k}의 최신 {v} 하나씩만 가지고 전체 {d} 구해줘"] if not dev else [
               f"{k}별 맨 나중에 쓴 {v} 한 건씩의 {e} 보자",
               f"{k} 이름과 {obj(v)} 계속 받을 건데 마지막 기록으로 갱신해서 전체 {a}만 표시할래요",
               f"{k}당 최종 {v}만 가지고 {c}인지 궁금해",
               f"같은 {k}의 {topic(v)} 바뀔 수 있어. 최신 것만 남겨서 전체 {b} 보고 싶다"]
        return plan(key="yes",write="upsert",reduce=r), t
    fill(110,4,refresh)


    # Direct actions deliberately include both fixed increment and unit count.
    def step():
        activity=pick(words(
            "물을_마실 스트레칭할 문제를_풀 도장을_찍 포장을_마칠 청소를_끝낼 간식을_참을 연습을_끝낼 "
            "바구니를_채울 책을_다_읽을 주문을_받을 주문을_끝낼 짐을_옮길 줄을_넘을 운동할 출석할 "
            "공을_던질 회의를_마칠 복습할 집에_걸어갈 쓰레기를_주울 도시락을_쌀 계단을_오를 배송을_끝낼 "
            "심부름할 글을_쓸 손님이_들어올 손님이_나갈 설거지를_끝낼 낚시에_성공할 커피를_참을 "
            "뜨개질로_한_줄_완성할 그림을_끝낼 영상_하나를_볼 세탁할 득점할 정답을_맞힐 목표를_달성할 "
            "전화가_올 불량품이_나올 물건을_팔 엽서를_보낼 사탕을_나눠줄 화분에_물을_줄 산책을_마칠 "
            "블록을_쌓을 골을_넣을 턱걸이할 박수를_칠 전화할 차가_지나갈 책장을_넘길 단어를_외울 "
            "한_바퀴_돌 달리기를_마칠 봉사할 생산을_마칠 간식을_만들 빨래를_갤 정리할 명상할 "
            "비행기가_지나갈 종이를_접을 수업을_마칠 스쿼트할 손을_씻을 칭찬받을 약속을_지킬 "
            "배달을_마칠 경기를_이길 운동화를_신을 계단을_다_오를 대화를_마칠 카드를_뒤집을 "
            "한_단계를_깨고_나올 게임을_끝낼 라운드를_마칠 아기가_웃을 새를_발견할 방문객이_올 창문을_열 "
            "종이컵을_아낄 기차가_지나갈 스트라이크를_칠 이메일을_보낼 번역을_마칠 속도를_측정할",
            "피아노_곡을_완주할 합격할 꽃을_심을 엽서를_팔 강아지에게_간식을_줄 유리병을_모을 "
            "편지를_받을 직접_빵을_구울 퍼즐을_맞출 전시를_볼 자전거로_출근할 동전을_줍게_될")).replace("_"," ")
        if rng.random()<.36:
            t=[f"{activity} 때마다 버튼 누르면 한 번씩 세 줘.",
               f"{activity} 때 쓸 횟수 카운터 필요해",
               f"몇 번 했는지 까먹어서 그래. {activity} 때마다 하나씩 올리고 싶어",
               f"{activity} 때 한 번씩 누를게. 지금까지 총 몇 번인지 보여 줘"] if not dev else [
                f"{activity} 때마다 화면을 톡톡 찍어서 개수 좀 세자",
                f"{activity} 때 손으로 탭해서 횟수를 기록할래",
                f"{activity} 때 쓸 건데 지금 몇 번째인지 안 헷갈리게 누를 때마다 하나 더해 줘",
                f"횟수만 세고 싶어. {activity} 때마다 눌러 둘게"]
        else:
            v=str(pick([2,3,4,5,10,15,20,25,30] if not dev else [7,11,17]))
            val=pick([v+"점",v+"00원",v+"000원"])
            t=[f"{activity} 때마다 한 번 누르면 {val}씩 더해 줘",
               f"{activity} 때 한 번에 {val}씩 쌓으면 지금껏 얼마야? 매번 누를게",
               f"한 번당 {val} 적립이야. {activity} 때 쓸 버튼이랑 누적 합계 필요해",
               f"{activity} 때마다 {val}씩 모을래. 터치로 올리게 해 줘"] if not dev else [
                f"{activity} 때 탭 한 번에 {val} 누적해 줘",
                f"{activity} 때마다 {val} 쌓이는 걸 직접 눌러 기록하고 싶다",
                f"{activity} 때 {val}씩 얻어. 클릭하면 총액이 늘어나는 식으로 부탁해요",
                f"{activity} 때 한 번 누를게요. 횟수에 {val} 곱한 값 좀 보여 줘"]
        return plan("step"),t
    fill(190,9,step)

    modes = {
        "ratio":words("팬케이크 케이크 볶음밥 주먹밥 떡볶이 파스타 라면 잡채 불고기 오믈렛 잼 푸딩 수프 만두 김밥 국수 "
                  "피자 쿠키 샐러드 된장찌개 오므라이스 죽 부침개 식빵 크림빵 덮밥 카레 머핀 식혜 갈비찜",
                  "닭갈비 수제비 크루아상 바나나빵 미역국 케첩"),
        "timer":words("낮잠 빨래 운동 요리 독서 스트레칭 숙제 정리 회의 글쓰기 식사 발표 휴식 명상 청소 샤워 기다리기 "
                  "재활 체조 쉬는시간 강의 작업 연습 준비시간 자습 토론 설거지 집중 필사 수업 공부",
                  "발성연습 걷기 물주기 기타연습 가습"),
        "draw": words("간식 메뉴 책 영화 장소 노래 주제 음식 작품 색깔 과제 놀이 게임 여행지 물건 선물 식당 카페 공원 "
                 "저녁메뉴 점심메뉴 아침메뉴 야식메뉴 디저트 상품 경품 사진 도시 이름 문제 음료 도전과제 행사 강좌 "
                 "후보 질문 숫자 동물 악기 반찬 산책코스 목적지 관광지 운동 취미 아이디어 재료 레시피 공연 일거리 "
                 "발표주제 미션 가게 동네 순서표 운동종목 드라마 빵 책제목 캐릭터 날짜 요일 시간대 묘기 광고문구 "
                 "닉네임 문구 장소 동화 동화책 와인 보드게임 게임종목 노래제목 시 구호 조이름 구단 춤 반이름 간판",
                 "막간놀이 박물관 전시회 등산로 별자리 동시"),
        "quiz": words("영단어/뜻 영어/한글 한자/뜻 한자/음 도시/국가 한국어/영어 국가/수도 문제/정답 작품/작가 "
                  "용어/정의 개념/설명 숙어/뜻 단어/해석 사자성어/의미 명사/성별 질문/답 약어/원래표현 어휘/뜻 "
                  "화학기호/원소 사건/연도 사람/생일 한국사사건/연도 동물/분류 단어/반의어 단어/동의어 나라/화폐 "
                  "악기/종류 곡/작곡가 영화/감독 그림/화가 영어단어/발음 지명/위치 도시/나라 병명/증상 부품/기능 "
                  "책/지은이 브랜드/원산지 독일어/의미 일본어/한국어 중국어/뜻 프랑스어/해석 원소/원자번호 고사성어/풀이 "
                  "질문/정답 설명/용어 공식/이름 작가/대표작 날짜/사건 단축키/기능 속담/풀이 영어표현/뜻",
                  "건물/건축가 원소/분류 별/별자리 식물/학명 관용어/의미"),
        "log":words("음식/기분 식단/증상 일과/느낌 제목/내용 손님/요청 고객/메모 이름/특징 운동/후기 장소/소감 "
                 "메뉴/평가 약/반응 지출항목/이유 식사/컨디션 날짜/일과 업무/결과 문제/해결법 증상/대처 책/감상 "
                 "사람/선물 영화/감상평 할일/진행상황 가게/특징 상대/대화 주제/의견 아이디어/설명 프로젝트/진척사항 "
                 "물품/보관위치 제품/불만 여행지/추억 행사/후기 꿈/기분 작품/해석 친구/관심사 수업/배운점 실수/교훈 "
                 "장소/인상 날씨/옷차림 물건/주인 품목/비고 날짜/감사한일 메뉴/재료 재료/보관장소 주문/요청사항 "
                 "팀원/담당업무 작업/특이사항 관찰대상/관찰내용 증세/상태 운동/몸상태 일자/사건 문구/출처 물품명/위치",
                 "행선지/소감 별명/취향 가사/느낌 동네/구경거리 방문지/후기")
    }
    context=words("캠핑 여행 야유회 소풍 이사 등산 운동회 장애물경기 학예회 회식 운동 면접 홈파티 회의 수련회 개강 "
                  "신입생모임 공연 체육시간 독서모임 연말행사 전시 박람회 공방수업 졸업식 송년회 행사 바비큐파티 "
                  "친선경기 조별과제 스터디 대회 연극 워크숍 수학여행 아침조회 볼링모임 합주 토론회 교육 훈련 파티 "
                  "영어수업 수영강습 체험학습 교류회 동아리활동 친목회 강습 오리엔테이션 주말모임 봉사활동 "
                  "반모임 결혼식 생일잔치 운동모임 월례회의 모임 가족여행 대청소 발표회 전지훈련 촬영 축제 "
                  "동창회 기념식 웅변대회 간담회 취미교실 야외공연 물놀이 리허설 축구교실 댄스수업 음악수업 "
                  "설명회 퀴즈대회 시상식 과학실험 단합대회 연수 농구교실 학술대회 요리교실 미술시간 운동시간 "
                  "봉사모임 체육대회 합숙 독서캠프 야외학습 발표수업 학교축제 종강파티 조찬모임 야영",
                  "친목행사 체조교실 뮤지컬 기획회의 마을잔치 도예수업 봄나들이")

    def action(mode):
        k=pick(modes.get(mode,context))
        if mode=="ratio":
            a,b=rng.sample(range(2,12) if not dev else range(3,10),2)
            t=[f"{k} {a}인분 레시피를 {b}인분으로 환산해 줘",
               f"원래 {a}명 먹는 {k} 재료, {b}명이면 얼마나 들지?",
               f"{k} 기본 분량은 {a}인분인데 {b}인분 만들려고. 재료 양 좀 맞춰 줘",
               f"{k} {a}인분 기준에서 {b}인분에 필요한 재료별 분량 계산"] if not dev else [
                f"{k} 재료가 {a}인분 기준이거든. {b}명 먹게 조절하고 싶어",
                f"{a}인분짜리 {k} 만드는 법 보고 {b}인분 재료 계산하고 싶다",
                f"{k} {a}명 분량을 {b}명 분량으로 바꿀 때 재료는?",
                f"{k}가 {a}인분 기준인데 {b}인분 하려면 각 재료 얼마나 써야 해?"]
        elif mode=="timer":
            v=str(pick(range(2,61) if not dev else range(61,70)))+pick(["초","분"])
            t=[f"{k}용 {v} 타이머 만들어 줘",f"{k}할 때 {v}만 재 줘",
               f"지금 {k} 중이야. {v} 카운트다운 부탁해",f"{v} 동안 {k}하게 남은 시간 보여줘"] if not dev else [
                f"{k}에 쓸 건데 {v}부터 0까지 시간 줄어들게 해 줘",f"{k} 시간 {v} 맞춰 두고 싶다",
                f"{v}만 {k}하려고. 타이머 가능해?",f"{k} 중에 {v} 재는 시계 좀"]
        elif mode=="draw":
            t=[f"{k} 목록에서 하나 무작위로 뽑아 줘",f"{k} 고르기 힘들다. 내가 쓴 것 중 딱 하나 정해 줘",
                f"후보 적으면 {k} 하나 랜덤으로 골라 줄래?",f"{k} 하나 정하는 룰렛 필요해"] if not dev else [
                f"{k} 여러 개 보내면 그중에서 하나 대신 결정해 줄래",f"{k} 하나 제비뽑기로 정하자",
                f"입력한 {k} 중 딱 하나만 추첨해 줘",f"{k} 못 정하겠어. 적어 놓은 것 중 하나만 찍어 줘"]
        elif mode=="task":
            t=[f"{k} 준비물 체크리스트 만들어 줘",f"{k} 때 챙길 거 적어 놓고 하나씩 체크할래",
               f"{k} 준비하는데 챙긴 거랑 빠진 거 구분하고 싶어",f"{k} 준비물 적고 다 챙겼는지 표시하게 해 줘"] if not dev else [
                f"{k}에 필요한 물건을 목록으로 쓰고 챙길 때마다 표시하고 싶다",f"{k} 갈 때 가져갈 것들 체크하는 거",
                f"{k} 준비물 목록에 완료 표시도 좀",f"{k} 가기 전에 짐 빠짐없이 챙겼는지 확인하게 해 줘"]
        elif mode=="pair":
            t=[f"{k} 때 둘씩 짝지어 줘",f"{k} 참석자 이름 넣을 테니 두 명씩 한 조로 나눠줘",
               f"{k} 참가자들끼리 파트너 정하고 싶어",f"{k}에서 2인 1조로 편성해야 해"] if not dev else [
                f"{k} 갈 사람들 두 명씩 묶어 줄래?",f"{k} 참여자들을 짝꿍 만들어 주고 싶네",
                f"{k} 명단 주면 두 사람씩 붙여 줘",f"{k} 조 편성 좀. 한 조에 2명이야"]
        elif mode=="vote":
            t=[f"{k} 투표 집계 도와줘",f"{k}에서 후보별로 표를 얼마나 받았는지 세고 싶어",
               f"{k} 투표 중인데 한 표씩 더하고 득표수 보게 해 줘",f"{k} 때 쓸 개표판 필요해"] if not dev else [
                f"{k}에서 후보마다 한 표씩 받아서 세는 앱",f"{k} 표 개수 세기 쉽게 도와 줘",
                f"{k} 때 쓸 득표 현황판 좀",f"{k}에서 투표한 결과를 직접 한 표씩 입력하려고 해"]
        else:
            x,y=k.split("/")
            if mode=="quiz":
                t=[f"{and_(x)} {obj(y)} 적어 두고 퀴즈 풀래",f"{x} 보고 {obj(y)} 맞혀 보고 싶어",
                   f"{x} 앞에 쓰고 {y} 뒤에 넣는 암기 카드 만들어줘",f"{x} 보면 {y} 생각나게 {topic(y)} 가리고 복습할래"] if not dev else [
                    f"{x} 외우게 {y} 숨겼다 정답 볼 수 있게 해 줘",f"{and_(x)} {y} 쌍으로 플래시카드 공부하려고",
                    f"{obj(x)} 먼저 보여주고 {subject(y)} 뭔지 혼자 시험 보게 해 줘",f"{and_(x)} {y} 짝 맞히는 낱말 카드 필요해"]
            else:
                t=[f"{and_(x)} {obj(y)} 함께 기록하는 일지 만들어 줘",f"{x} 옆에 {y} 적고 나중에 같이 볼래",
                   f"매번 {x}, {y} 한 줄씩 남겨서 모아 보고 싶어",f"{and_(x)} {obj(y)} 쌍으로 적어 두는 메모장 필요해"] if not dev else [
                    f"{and_(x)} {y} 묶어서 차곡차곡 적어 보자",f"{x} 하나에 {y} 하나를 붙여 기록할 거야",
                    f"{x} 적으면서 {y}도 같이 쓸 수첩 원해요",f"기록장에 {and_(x)} {obj(y)} 나란히 남기고 싶어"]
        return plan(mode), t

    for mode,n in [("ratio",90),("timer",85),("draw",70),("quiz",45),
                   ("log",44),("task",80),("pair",80),("vote",80)]:
        fill(n,5,lambda:action(mode))


    def other():
        k=pick(context)
        t=pick([
          [f"{k} 사진을 자동으로 공유해 줘",f"{k}에서 찍은 사진을 다 같이 볼 수 있게 자동으로 올려줘",f"{k} 사진 자동 전송 부탁해",f"{k} 때 사진 찍으면 바로 모임 사람들한테 보내줘"],
          [f"{k} 장소까지 길 찾고 싶어",f"{k} 가려면 여기서 어떻게 가?",f"내 위치에서 {k} 하는 곳까지 지도 보여줘",f"{k} 가는 길 안내 좀 해 줘"],
          [f"{k} 참석자들한테 공지 문자 좀 보내줘",f"{k} 참여자 전원에게 안내 메시지 발송해 줘",f"{k} 공지 문자 돌려줘",f"{k}에 오는 사람들한테 소식 문자로 전달해 줄래?"],
          [f"{k} 일정 내 달력에 등록해 줘",f"{k} 날 내 캘린더에 넣어줘",f"{k} 일정을 폰 달력에 저장해 줘",f"{k} 날짜를 내 일정 앱에 추가해 줄래?"],
          [f"{k} 명단 엑셀 파일에서 읽어줘",f"{k} 참석자를 엑셀에서 가져오고 싶어",f"첨부한 엑셀에서 {k} 참가자들 이름 뽑아 줘",f"{k} 때 누가 오는지 시트 파일 열어서 확인해 줘"],
        ])
        return plan("other"),t
    fill(160,7,other)
    rng.shuffle(rows)
    return rows


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dev",action="store_true")
    parser.add_argument("--stats",action="store_true")
    args=parser.parse_args()
    data=families(args.dev)
    if args.stats:
        other=families(not args.dev)
        assert not {norm(t) for row in data for t in row['texts']} & {norm(t) for row in other for t in row['texts']}
        for k in plan():
            print(k,Counter(row['plan'][k] for row in data),file=sys.stderr)
        print(len(data),sum(excluded(row['plan']) for row in data),file=sys.stderr)
    for row in data:
        print(json.dumps(row,ensure_ascii=False,separators=(",",":")))
