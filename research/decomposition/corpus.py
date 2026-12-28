"""Synthetic Korean objectives with independent, typed graph supervision."""

import re
import random

# The field groups are part of the supervised representation, not prompts.
GROUPS = {
    "state": "rows name value group units extra date done counter opponent history roster phase formula price quantity rate people funds".split(),
    "condition": "unique pending lower upper within nonnegative cap victory leadTwo whole".split(),
    "calculation": "count sum mean min max delta balance progress groupBy asc desc product plus minus period turn gap winner total discount markup share capacity remainder".split(),
    "action": "append toggle pick draw shuffle increase decrease scoreOther variable reset undo recalculate".split(),
}
LABELS = sum(GROUPS.values(), [])
SLOTS = (
    "lower upper budget goal start step period turn first second rate people".split()
)
HOLD = [
    set(x.split())
    for x in [
        "unique pending",
        "draw count",
        "groupBy upper",
        "product balance",
        "lower mean",
        "groupBy done",
        "period balance",
        "leadTwo turn",
        "nonnegative history",
        "phase progress",
        "discount share",
        "markup capacity",
    ]
]


def examples(n=46080, seed=8319):
    r = random.Random(seed)
    pick = r.choice

    def alt(s):
        return pick(s.split("|"))

    def chance(p=0.5):
        return r.random() < p

    def num(slot, choices=None):
        if chance(0.25):
            return alt("정한 |원하는 |입력한 |설정한 ")
        opts = choices or [
            3,
            5,
            7,
            10,
            15,
            20,
            30,
            50,
            100,
            200,
            1000,
            50000,
            150000,
            r.randint(2, 250),
        ]
        x = pick(opts)
        if x in literals.values():
            x = max(opts) + r.randint(1, 120)
        literals[slot] = x
        return str(x)

    def add(keys, options):
        tags.update(keys.split())
        if options:
            parts.append(alt(options))

    def budget():
        b = num("budget")
        add(
            "balance",
            f"예산 {b}원에서 얼마나 남는지|한도가 {b}원인데 얼마나 더 쓸 수 있나|{b}원 중 잔액도 궁금해|{b}원 안에서 남은 돈을 알게|{b}원에서 쓴 만큼 차감하고 싶어|남은 예산이 궁금해 예산은 {b}원이야",
        )

    def goal():
        t = num("goal")
        add(
            "progress",
            f"목표 {t}까지 몇 퍼센트인지|목표가 {t}인데 달성률을 알고 싶어|{t}까지 얼마나 해냈는지 비율로|{t}개 중 진행률도|목표치 {t}의 몇 %를 채웠나|{t}까지 얼마나 왔는지도 궁금해",
        )

    def rows():
        typ = pick(
            ["numeric", "money", "money", "numeric", "list", "list", "list", "list"]
        )
        tags.update(["rows", "append"])
        obj = alt("친구|참가자|발표자|학생|팀|참석자|사람|후보|이름|손님|선수")
        todo = alt(
            "할 일|준비물|장 볼 것|숙제|질문|심부름|읽을 책|여행 짐|주문|업무|과제|재료|미션|물건|초대 명단|연락할 사람|집안일|보고 싶은 영화|일감|예약"
        )
        unit = (
            alt(
                "수입|쓴 돈|지출|금액|비용|매출|가격|경비|용돈|식비|판매 금액|회비|이용료|결제 금액|입금액|사고 싶은 물건 가격"
            )
            if typ == "money"
            else alt(
                "점수|양|몸무게|거리|시간|길이|온도|습도|공부한 시간|속도|무게|걸음 수|수량|높이|점심 대기 시간|수확량|평점|칼로리|작업량|연습량|마신 물|독서량|소요 시간|측정값|얼마나 했는지"
            )
        )
        cat = alt(
            "사람|종류|종목|카테고리|팀|품목|날짜|지점|장소|항목|친구|과목|메뉴|담당자|참가자|나라|사용처|지역|동아리|매장|분류|개인|반|그룹|모둠"
        )
        by = chance(0.35)
        if by:
            add(
                "group groupBy",
                f"{cat}별로 나눠서|{cat}마다 따로|각 {cat}의|{cat} 기준으로 묶어|어떤 {cat}에 속하는지에 따라|{cat}별|{cat} 단위로|{cat}별로 각각|{cat}에 따라 따로",
            )
        if typ == "list":
            draw = chance(0.5)
            name = obj if draw and chance(0.72) else todo
            add(
                "name",
                f"{name} 명단을 만들고|{name}를 적어 두고|여러 {name} 중에서|{name}을 모아 놓고|{name} 목록을 관리하려고 해|{name} 하나씩 넣으면|{name}을 정리하고 싶어|{name}를 기억해 두고|{name} 목록이 있어|{name}이 여러 개 있는데",
            )
            if draw:
                op = pick(["pick", "draw", "draw", "shuffle"])
                add(
                    op,
                    {
                        "draw": "한 번 뽑힌 사람은 빼고 랜덤으로 하나씩 뽑고 싶어|무작위로 하나씩 고르되 다시 안 나오게|제비뽑기처럼 한 명씩 중복 없이 뽑고|뽑은 건 다시 안 나오게 추첨|한번 걸린 사람 빼고 다음 사람 뽑기|한 명씩 뽑는데 다 나올 때까지 같은 사람이 안 걸리게|한 번 나온 건 제외하고 무작위로 하나씩|뽑을 때마다 남은 후보 중에서만 랜덤으로|순서대로 하나씩 추첨하되 중복 당첨은 안 돼",
                        "pick": "아무거나 하나 추천해 줘|무작위로 한 명 정하고 싶어|랜덤으로 하나 뽑고|추첨으로 골라 줘|아무나 한 명 선택|제비뽑기로 한 명 뽑아|누가 할지 랜덤으로 정해 줘",
                        "shuffle": "순서를 섞고 싶어|발표 순서를 무작위로 정하고|랜덤으로 순서를 짜 줘|차례를 공평하게 섞어|전체 순서를 제비뽑기로 정해줘|순서를 뒤죽박죽 섞어 줘",
                    }[op],
                )
        else:
            add(
                "value",
                f"{unit}를 기록하면서|{unit}을 입력하면|{unit}을 계속 적어 두고|여러 번 {unit}를 재는데|{unit}이 매번 달라서|{unit} 내역을 관리하고|각각 {unit}을 받아서|{unit} 모아서|{unit}을 매번 더 적고|{unit} 기록이 쌓이면|각 {unit}이 있어",
            )
            if chance(0.4):
                add(
                    "name",
                    "이름도 같이|내역에 간단한 메모도|어떤 건지 항목명과 함께|각 항목의 이름도 남기고|무엇인지 같이 적고",
                )
            if chance(0.22):
                add(
                    "units product",
                    "각각 단가에 개수를 곱해서|하나당 가격과 수량으로|몇 개씩 샀는지까지 반영해서|수량만큼 계산해서|가격에 개수를 곱한 금액으로|몇 개 팔았는지랑 단가로|물건마다 개수랑 가격이 다른데",
                )
            if chance(0.17):
                if chance():
                    add(
                        "extra plus",
                        "거기에 추가 요금도 합쳐서|각각 관리비도 더해서|두 값의 합으로|배송비도 포함해서",
                    )
                else:
                    add(
                        "extra minus",
                        "각각 수수료를 빼고|두 값의 차이로|입금에서 출금을 뺀 차액으로|쓴 비용을 제하고",
                    )
            for key, p, opts in [
                (
                    "lower",
                    0.21,
                    "이상만|보다 작지 않은 것만|이상인 것만|이상만 골라서|부터만|이상인 경우에만|이상인 기록만",
                ),
                (
                    "upper",
                    0.21,
                    "이하만|넘지 않는 것만|까지인 것만|이하인 경우만|이하만 골라서|이하거나 같은 것만|이하인 기록만",
                ),
            ]:
                if chance(p):
                    v = num(key)
                    add(key, v + " " + alt(opts))
            if typ == "money" and chance(0.42):
                budget()
                if chance(0.46):
                    add(
                        "within",
                        "예산 넘으면 안 들어가게|돈이 모자라면 못 쓰게|한도를 초과하는 지출은 막고|잔액이 음수가 되면 거절해",
                    )
            elif chance(0.17):
                goal()
            metrics = {
                "mean": "평균이 궁금해|보통 얼마인지|평균치도|한 번에 평균 얼마나 되는지|평균값을 알고 싶어|평균도 같이",
                "sum": "다 합쳐서 얼마인지|모두 더한 값|총합도 보고|지금까지 총 얼마인지|누적 합계|합산해서 비교하고|전부 얼마인지|합계가 궁금해|누적량",
                "min": "최솟값|가장 낮은 값|제일 작은 값|최저도|가장 적은 값|최소가 얼마인지",
                "max": "최댓값|최대치|가장 높은 값|제일 큰 수치|최고 기록|제일 많이 나온 값",
                "delta": "직전과 차이|바로 전과 비교해서 얼마나 변했는지|직전 기록보다 얼마나 늘었는지|지난번과의 변화량",
            }
            for k in r.sample(list(metrics), pick([1, 1, 1, 2, 2, 3])):
                add(k, metrics[k])
            if chance(0.23):
                if chance():
                    add(
                        "asc",
                        "가장 작은 순서로|낮은 순으로|오름차순으로|싼 것부터|적은 순으로 정렬",
                    )
                else:
                    add(
                        "desc",
                        "큰 것부터 순서대로|가장 높은 순으로|많은 순서로|내림차순으로|비싼 순으로 정렬",
                    )
        if chance(0.17):
            add("date", "날짜도 함께 남기고|언제인지도 적고|날짜와 같이 기록하고")
        if "name" in tags and chance(0.28):
            add(
                "unique",
                "같은 이름 두 번 등록은 안 돼|중복 등록은 막아 줘|명단에 같은 이름은 한 번만|같은 건 한 번만 넣을 수 있게|이미 적은 걸 또 넣지 않게|중복해서 추가하지 못하게|똑같은 항목은 거절하고",
            )
        if (
            "name" in tags
            and not tags.intersection(["pick", "shuffle", "draw"])
            and chance(0.68)
        ):
            add(
                "done toggle",
                "끝난 건 체크하고|완료한 건 표시하고|처리 여부도 표시|완료 체크도 하고|한 건 다시 되돌릴 수도 있게|끝낸 것과 안 한 걸 구분하고|이미 했는지도 보고|하나씩 처리하면 표시해 두고",
            )
            if chance(0.52):
                add(
                    "pending",
                    "아직 안 한 것만 따로 보고|남은 것만 알고 싶어|미완료만 보이게|끝낸 건 빼고 나머지만 보려 해|남은 게 뭔지 확인하고|안 끝난 것만 추려 줘|끝나지 않은 것만 보자",
                )
        if chance(0.4) or (by and typ == "list"):
            add(
                "count",
                "개수를 알고 싶어|몇 건인지|총 몇 개인지|모두 몇 명인지|몇 번이나 되는지|갯수도|얼마나 많이 있는지 세고 싶어|남은 수를 확인하려고|몇 개나 남았는지도",
            )

    def events():
        tags.update(["counter", "increase"])
        sport = alt(
            "농구|풋살|탁구|보드게임|배드민턴|배구|게임|시합|경기|대결|내기|피구|테니스"
        )
        obj = alt(
            "뜨개질 몇 단 했는지|오늘 걸음 수|팔굽혀펴기|물 마신 잔 수|오늘 한 개수|푸시업|몇 바퀴 돌았는지|몇 번 했는지|완료한 횟수|연습 횟수|만든 개수|손님 수|코바늘 단 수|줄넘기|스쿼트|반복 횟수"
        )
        kind = pick(
            [
                "score",
                "score",
                "cycle",
                "roster",
                "stock",
                "stock",
                "counter",
                "counter",
                "counter",
            ]
        )
        if kind == "score":
            add(
                "opponent scoreOther",
                f"친구랑 {sport} 하는데 두 팀 점수를 매기고|둘이서 {sport} 중인데 양쪽 득점을 세고|{sport}에서 서로 점수를 따는데|우리랑 상대가 {sport} 할 때 누가 몇 점인지|{sport} 스코어를 기록하고|{sport} 두 사람 점수를 올리면서|두 편으로 나눠 {sport} 하고 있어|{sport} 중에 점수판이 필요해",
            )
            if chance(0.73):
                g = num("goal", [5, 7, 10, 11, 15, 21, 25])
                add(
                    "victory winner",
                    f"{g}점 먼저 따면 이겨|{g}점제야|먼저 {g}점에 도달하면 승리|{g}점 경기야|목표는 {g}점이고 끝나면 승자를 알려 줘|{g}점이 되면 끝이야",
                )
                if chance(0.37):
                    add(
                        "leadTwo",
                        "두 점 차이가 나야 해|듀스가 있어|최소 2점 차로 이겨야 해|동점이면 듀스|두 점 앞서야 이겨",
                    )
            elif chance(0.67):
                add(
                    "winner",
                    "누가 이기고 있는지|어느 팀이 앞서는지|선두가 누구인지|승자도 알려줘",
                )
            if chance(0.47):
                a = num("turn", [1, 2, 3, 5])
                add(
                    "turn",
                    f"서브가 {a}점마다 바뀌어|{a}점마다 누가 서브하는지|{a}점마다 번갈아 서브|공격권은 {a}점마다 교대|{a}점마다 차례를 바꾸고 싶어",
                )
            if chance(0.43):
                add("gap", "몇 점 차인지|점수 차이도|격차가 얼마인지|얼마나 앞서나")
            if chance(0.22):
                add("total", "양 팀 합계도|둘이 합쳐서 몇 점인지|총 득점도")
        elif kind == "roster":
            add(
                "roster turn",
                "여럿이 돌아가면서 할 건데 누구 차례인지|친구들 이름을 적고 순서대로 한 명씩 돌아가려 해|명단 순서대로 돌아가면서 맡을 사람을 정하고|사람들이 번갈아 가면서 할 건데 이름 순서대로 계속 반복|아이들 순번이 계속 돌게 하고",
            )
            if chance(0.7):
                a = num("turn", [1, 2, 3, 4, 5])
                parts.append(f"{a}번씩 하고 바뀌어")
        elif kind == "stock":
            obj = alt(
                "남은 재고|가게에 들어온 사람 수|남아 있는 개수|스티커 개수|창고 물량|지금 인원|쿠폰 장수|모은 포인트|재료 수량|통장 잔고|보유 수량|물통에 남은 물"
            )
            add(
                "decrease",
                f"{obj}를 늘리거나 줄이려고 해|{obj}가 들어오기도 하고 나가기도 해|{obj}가 생길 때 더하고 쓰면 빼고|{obj}를 더했다 뺐다 할 때|{obj} 입출고를 관리해|{obj}에 추가하고 사용한 만큼 차감",
            )
            if chance(0.8):
                add(
                    "variable",
                    "한 번에 바뀌는 양이 매번 달라|입고와 출고 수량을 직접 정해서|수량을 원하는 만큼씩|증감량은 그때그때 정하고|얼마나 바뀌었는지도 내가 넣을게",
                )
            if chance(0.71):
                add(
                    "nonnegative",
                    "부족하면 못 빼게|마이너스는 안 돼|있는 것보다 많이 나가면 막아 줘|0 아래로 내려가지 않게|음수가 되면 거절하고|잔액보다 많이 쓸 수 없게|없는 걸 쓸 수 없게",
                )
        elif kind == "cycle":
            a, b = num("first", [1, 2, 3, 4, 5, 8]), num("second", [1, 2, 3, 5, 6, 10])
            add(
                "phase",
                f"겉뜨기 {a}단 안뜨기 {b}단을 반복하는데 다음에 뭘 뜨는지|첫 동작 {a}번 두 번째 동작 {b}번씩 번갈아 해|{a}번 작업하고 {b}번 쉬는 걸 되풀이하고 싶어|첫째 단계 {a}개와 둘째 단계 {b}개를 계속 반복하면서 어디까지 했는지|{a}줄은 첫 색으로 {b}줄은 다음 색으로 번갈아 짜고",
            )
        else:
            add(
                "",
                f"{obj}를 하나씩 세고 싶어|{obj} 카운터가 필요해|{obj}를 할 때마다 하나씩 올리고|{obj}를 세다가 까먹어|{obj}를 한 번씩 할 때마다 체크하려고|{obj}를 카운트하면서|{obj}를 할 때 하나씩 더하려고",
            )
            if chance(0.34):
                add(
                    "decrease",
                    "하나씩 빼기도 하고|반대로 줄이기도|거꾸로도 세고|내리는 것도 가능하게",
                )
        if kind not in ["roster", "score"]:
            if chance(0.29):
                s = num("start")
                parts.append(
                    alt(
                        f"처음에 {s}개가 있어|{s}부터 시작이야|시작할 때는 {s}야|현재 {s}개야"
                    )
                )
            if chance(0.24) and "variable" not in tags:
                a = num("step", [2, 3, 4, 5, 10])
                parts.append(
                    alt(f"{a}개씩 올려|한 번에 {a}씩 증가해|할 때마다 {a}씩 더해 줘")
                )
            if chance(0.39):
                a = num("period", [2, 3, 4, 5, 8, 10, 20])
                add(
                    "period",
                    f"{a}단마다 무늬를 바꿔야 해|{a}번마다 쉬는 시점을 알려줘|{a}개마다 표시해 줘|{a}번 할 때마다 신호를 보고 싶어|매 {a}회마다 구분해 줘|{a}의 배수가 되면 알려줘|{a}번씩 한 묶음으로 세고 다음까지 몇 번 남았는지",
                )
            if chance(0.65):
                if chance():
                    goal()
                else:
                    g = num("goal")
                    add(
                        "balance",
                        f"목표 {g}까지 몇 개 남았는지|총 {g}개인데 남은 양을 알고 싶어|{g}까지 얼마나 더 해야 하나|한도는 {g}이고 앞으로 몇 개를 더 할 수 있는지|{g}까지 남은 횟수도",
                    )
                if chance(0.35):
                    add(
                        "cap",
                        "목표를 넘지 않게|목표치가 되면 멈춰 줘|한도 이상으로 올리면 안 돼|꽉 차면 더 못 올리게",
                    )
        if chance(0.35):
            add(
                "history",
                "변경 내역도 남겨 줘|기록을 나중에 다시 보고 싶어|변화 과정도 한눈에|언제 얼마나 바뀌었는지 내역도|순서대로 기록도 보고|지금까지 어떻게 변했는지도",
            )
        if chance(0.4):
            add(
                "undo",
                "잘못 세면 되돌리고|마지막 실수는 취소하게|방금 한 걸 무를 수 있게|한 단계 되돌릴 수도|잘못 누르면 취소도",
            )
        if chance(0.23):
            add(
                "reset",
                "처음부터 다시 시작할 수도|초기화도|다시 처음으로 돌아가게|한 판 끝나면 새로 시작",
            )

    def formula():
        tags.update(["formula", "price", "recalculate"])
        parts.append(
            alt(
                "살 물건 가격이 있는데|전체 금액으로|식비를 계산하는데|친구들과 저녁 먹은 값을|원래 가격에서|여행 비용으로|상품 금액을 바꿔가며|주문 금액을 가지고|얼마를 내야 하는지|밥값에|숙박비가 있는데|돈 계산 좀 도와줘|가격을 알면"
            )
        )
        if chance(0.29):
            add(
                "quantity product",
                "한 개 가격이랑 주문 수량으로|여러 개 살 때 전체 금액|단가에 개수를 곱해서|개당 얼마고 몇 개 살지에 따라",
            )
        pct = pick(["discount", "discount", "markup", "markup", ""])
        if pct:
            t = num("rate", [5, 10, 15, 20, 25, 30, 50])
            if pct == "discount":
                add(
                    "rate discount",
                    f"{t}% 할인받으면|{t}퍼센트 세일하면|{t}% 깎아 줬을 때|할인율 {t}%를 적용하고|{t}프로 싸게 사면|쿠폰으로 {t}%를 빼고",
                )
            else:
                add(
                    "rate markup",
                    f"{t}% 부가세를 붙여서|팁 {t}퍼센트를 포함해서|수수료 {t}%를 합쳐서|{t}% 오른 뒤|세금 {t}프로까지 더해서|봉사료 {t}%도 넣어서",
                )
        if chance(0.35):
            add(
                "extra plus",
                "배송료도 포함하고|추가 비용을 합치고|따로 든 고정비까지 더하고",
            )
        elif chance(0.24):
            add(
                "extra minus",
                "먼저 낸 금액은 빼고|선결제한 만큼 덜고|쿠폰 금액을 제하고",
            )
        if chance(0.49):
            a = num("people", [2, 3, 4, 5, 6, 7, 8, 9, 10])
            add(
                "people share",
                f"{a}명이 공평하게 나눠 내면 얼마씩인지|{a}명끼리 더치페이|{a}명이서 똑같이 부담할 금액|{a}명이 나눠서 각자 얼마인지|{a}명일 때 한 사람당 얼마인지|{a}명이서 엔빵해 줘|{a}인 기준 일인당 얼마야",
            )
            if chance(0.3):
                add(
                    "whole remainder",
                    "원 단위로 나눠서 나머지도|딱 나눠떨어지지 않으면 남는 돈도|정수로 나눠서 남는 금액도",
                )
        elif "product" not in tags and chance(0.62):
            b = num("budget")
            add(
                "funds capacity whole remainder",
                f"예산 {b}원으로 최대 몇 개 살 수 있는지|가진 돈 {b}원으로 몇 개 사고 얼마나 남을까|{b}원 안에서 살 수 있는 개수와 잔돈도|{b}원으로 몇 개까지 가능한지|지갑에 {b}원이면 얼마나 살 수 있나",
            )
        elif chance(0.48):
            tags.add("funds")
            budget()
        if len(tags) == 3:
            add("rate discount", "할인받았을 때 최종 가격")

    intro = "|지금 |집에서 |오늘 |혼자 |주말에 |친구들이랑 |회사에서 |모임에서 |매일 |간단히 |아이가 |요즘 |내가 |계속 헷갈려서 그런데 |여럿이 같이 |평소에 |작은 가게를 하고 있어. |여행 중이야. |반 친구들이랑 |이번 주에 |연습하는데 |매번 헷갈려. |종이에 적다가 귀찮아서 |우리 가족이 |행사를 준비하는데 |동아리에서 |퇴근하고 |운동하면서 |가끔 |스마트폰으로 |자꾸 까먹어서 |친구랑 같이 |해야 할 게 많아서 |머릿속으로 하려니 어려워. |다음 주부터 |우리가 |나중에 다시 보고 싶어. |잘 모르겠어. |"
    suffix = "| 알고 싶어| 궁금해| 하고 싶어| 보고 싶어| 좀 알려줘| 확인하고 싶어| 한눈에 보고 싶어| 확인하려고 해| 가능할까?| 관리하고 싶어| 도와줄래?| 보고 싶어요.| 알고 싶거든| 계산해 줘| 알 수 있을까| 필요해| 하고 싶거든.| 하면 좋겠어| 해야 해| 부탁해||"
    count = 0
    while count < n:
        tags = set()
        literals = {}
        parts = []
        if chance(0.12):
            parts.append(
                alt(
                    "내일 날씨 알려줘|예약 좀 도와줘|친구에게 보내줘|타이머 시작|화면에 그림을 그려줘|지난 사진 정리해 줘|이번 달 일정을 알고 싶어|시간이 얼마나 걸리지|추천 좀 해 줘|저녁에 알람 맞춰 줘|글자 수가 궁금해|영어 단어 퀴즈|비밀번호를 저장해줘|노래 듣고 싶어|출발 시각이 궁금해|다 같이 몇 시에 만날까|오프라인으로 지도를 보고 싶어|글쓰기 연습|환율을 알려줘|내일 몇 시에 일어나야 할까|연락처를 찾아줘|모양을 그리고 색칠하고 싶어|구구단 연습|어떻게 해야 할지 모르겠어|지금 기분이 좋아|외운 걸 다시 복습하고 싶어|점수를 계산하지 마|잘못했어 바꿔줘|책상 위치를 바꿔 보고 싶어|오늘 운동해야 해|계산기|그림 일기를 그릴래|가위바위보 하자"
                )
            )
        else:
            pick([rows] * 5 + [events] * 4 + [formula] * 2)()
        if any(pair <= tags for pair in HOLD):
            continue
        if len(parts) > 2 and chance(0.4):
            tail = parts[1:]
            r.shuffle(tail)
            parts[1:] = tail
        text = (
            alt(intro) + alt(" | | |, |. | 그리고 | ").join(parts) + alt(suffix)
        ).strip()
        if len(re.findall("[가-힣a-z]+|[0-9]+", text)) > 48:
            continue
        count += 1
        yield text, sorted(tags), literals
