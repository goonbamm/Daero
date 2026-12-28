"""Seeded program supervision with phrase variants and occurrence-level literal spans."""

import random
import re
import unicodedata

OPS = [
    "none",
    "input",
    "param",
    "fixed",
    "done",
    "add",
    "sub",
    "mul",
    "div",
    "floorDiv",
    "lo",
    "hi",
    "discount",
    "markup",
    "clamp",
    "le",
    "ge",
    "lt",
    "gt",
    "sum",
    "mean",
    "min",
    "max",
    "count",
    "append",
    "toggle",
    "calculate",
    "reject",
]
UNITS = [
    "값",
    "금액",
    "시간",
    "수량",
    "단가",
    "인원",
    "점수",
    "거리",
    "무게",
    "보유량",
    "소요량",
    "할인율",
    "가산율",
    "추가액",
    "차감액",
    "예산",
    "상한",
    "하한",
    "기준",
    "목표",
    "비율",
    "분",
    "개수",
    "비용",
    "총액",
    "판매가",
    "원가",
    "횟수",
    "한도",
    "완료",
    "온도",
    "단위",
]
SCOPES = ["scalar", "row", "all", "group"]
HOLD = [
    set(pair.split())
    for pair in (
        "lo mean",
        "ge max",
        "mul min",
        "discount div",
        "hi group",
        "sub mean",
        "gt count",
        "markup floorDiv",
    )
]
N = 46080
SEED = 1257


def tokens(text):
    text = re.sub(r"(?<=\d),(?=\d)", "", unicodedata.normalize("NFC", text).lower())
    return re.findall(r"[가-힣a-z]+|[0-9]+(?:\.[0-9]+)?", text)


def labels(nodes):
    return {v for node in nodes for v in (node["op"], node["scope"])}


def plain(nodes):
    return [dict(n, op="param" if n["op"] == "fixed" else n["op"]) for n in nodes]


def stream(n=N, seed=SEED):
    rng = random.Random(seed)
    choose = rng.choice

    def pick(s):
        return choose(s.split("|"))

    def chance(p=0.5):
        return rng.random() < p

    def node(i, op, *args, scope="scalar", unit="값"):
        g[i] = {"op": op, "scope": scope, "args": list(args), "unit": unit}

    def param(i, name, choices=None, rate=0.72):
        if chance(rate):
            val = choose(
                choices
                or [
                    2,
                    3,
                    4,
                    5,
                    8,
                    10,
                    12,
                    15,
                    20,
                    25,
                    30,
                    40,
                    50,
                    60,
                    70,
                    80,
                    100,
                    120,
                    150,
                    300,
                    500,
                    1000,
                    5000,
                    10000,
                ]
            )
            node(i, "fixed", unit=name)
            g[i]["value"] = val
            return f"@{i}:{val}@"
        node(i, "param", unit=name)
        return pick("정한 |설정한 |원하는 |따로 정할 |입력할 ")

    prefix = (
        "|오늘|가족이랑|매주|이번에|요즘|동네에서|우리 모임에서|매일|팀끼리|학급에서|나중에|주말에|"
        "한 달 동안|내가|친구들과|회사에서|학생들이랑|이번 달|집에서|대회 때|출근하면서|캠핑 가서"
    )
    ending = (
        "|알고 싶어|알려줘|확인하고 싶어|궁금해|볼 수 있을까|보려고 해|계산해 줘|한눈에 보고 싶어|"
        "확인할 수 있으면 좋겠어|보고 싶어|구해 줘|보고 싶은데 가능할까|어떻게 될까"
    )
    metrics = {
        "sum": "합|총합|전체 합계|총량|합산한 값|합한 값|전부 더하면 얼마인지|다 합치면 얼마인지|합계|총 얼마인지|누적 합계|합산|모두 더한 결과",
        "mean": "평균값|평균|한 건당 평균|평균적으로 얼마인지|평균치|평균이 얼마인지|산술 평균|평균은 얼마일지",
        "max": "최댓값|최대치|가장 높은 값|최고 기록|제일 큰 값|가장 큰 값|가장 비싼 것|최고점|제일 높은 기록|최고 값|최댓값이 얼마인지|가장 많이 나온 값",
        "min": "최솟값|가장 작은 값|가장 싼 금액|제일 낮은 값|최저 기록|최저점|제일 저렴한 것|최소값|최저 금액|최소치|가장 적은 값|제일 적은 금액",
        "count": "개수|몇 개인지|건수|총 몇 건인지|해당하는 수|몇 명인지|기록 수|건이 몇 개인지|몇 번인지|몇 개나 되는지|몇 건인지",
    }
    attr = {
        "값": "기록|측정값|수치|실적|결과|데이터|값",
        "분": "연습 시간(분)|운동한 분|공부한 분|이용 시간(분)",
        "금액": "가격|사용 금액|지출|결제액|매출|금액|비용|수입|대금|식비|간식비|주문액|용돈|결제 금액|기부금|돈",
        "점수": "점수|성적|득점|시험 점수|점수|평점|기록 점수|포인트|성적표|채점 결과",
        "시간": "시간|머문 시간|공부 시간|운동 시간|연습 시간|소요 시간|독서 시간|사용 시간|근무 시간|걸린 시간",
        "거리": "거리|달린 거리|이동 거리|주행거리|걸은 거리",
        "무게": "무게|중량|몸무게|수확량|수확 무게",
        "수량": "수량|몇 개였는지|생산량|판매량|개수|물량",
        "온도": "온도|기온|수온|실내 온도",
        "횟수": "횟수|걸음 수|반복 횟수|참여 횟수|건수",
    }
    group = (
        "팀별로|종목별로|종류별로|카테고리마다|사람별로|반마다|방별로|날짜별로|품목별로|부서별|"
        "그룹별로|분류마다|분류별|각 반의|동아리별로|요일별로|각 사람의|항목별로 나눠|과목별로|프로젝트별로"
    )
    sign = {
        "ge": "이상|이거나 그보다 큰|이상인|부터|이 안 되는 건 빼고|미만은 제외하고",
        "le": "이하|이하인|까지|을 넘지 않는|초과는 빼고|보다 크지 않은",
        "gt": "초과|을 초과한|보다 큰|보다 높은|을 넘긴|이하 제외|넘는|보다 많이 나온|넘은",
        "lt": "미만|보다 작은|보다 적은|미만인|보다 낮은|이상인 건 빼고|에 못 미친",
    }
    count = 0
    while count < n:
        g = [
            {"op": "none", "scope": "scalar", "args": [], "unit": "값"}
            for _ in range(16)
        ]
        clauses = []

        def add(s, clauses=clauses):
            clauses.append(s.strip())

        def word(unit):
            return (
                {
                    "점수": "점",
                    "시간": "분",
                    "금액": "원",
                    "무게": "kg",
                    "거리": "km",
                    "수량": "개",
                    "온도": "도",
                    "횟수": "회",
                    "분": "분",
                }.get(unit, "")
                if chance(0.72)
                else ""
            )

        def transform(src, scope):
            op = pick("discount|markup|discount|markup|add|sub")
            if op in ("discount", "markup"):
                rate = param(
                    6,
                    "할인율" if op == "discount" else "가산율",
                    [2, 3, 5, 8, 10, 12, 15, 20, 25, 30, 40, 50],
                )
                affix = pick("%|퍼센트|프로")
                verb = (
                    pick(
                        "할인|깎고|할인 적용한|할인한 뒤|빼고|할인받은 후|할인가|세일|할인된"
                    )
                    if op == "discount"
                    else pick(
                        "가산|더 붙여서|부가세를 더한|인상|더한 뒤|추가한 뒤|세금 포함|수수료를 붙여|올려서|할증"
                    )
                )
                add(rate + affix + " " + verb)
            else:
                literal = param(6, "추가액" if op == "add" else "차감액")
                add(
                    literal
                    + "원 "
                    + (
                        pick("더한 뒤|추가하고|배송비를 붙이면|더 얹어")
                        if op == "add"
                        else pick("뺀 뒤|공제한 후|제하고|차감하고")
                    )
                )
            node(8, op, src, 6, scope=scope)
            return 8

        def clip(src, scope, slot, unit, total=False):
            op = pick("lo|lo|lo|hi|hi|clamp")
            which = (
                pick("합산한 뒤|합친 다음|최종 결과에|전체 합계 기준으로|마지막에")
                if total
                else pick(
                    "기록마다|각각|매번|한 건당|한 번에|하루에|건별로|한 사람당|기록 하나당|항목당|한 판에|회당|개별적으로"
                )
            )
            if op == "clamp":
                low = param(3, "하한", [1, 2, 3, 5, 10], 1)
                high = param(5, "상한", [20, 30, 40, 50, 100], 1)
                add(which + " 최소 " + low + " 최대 " + high + " 사이로 제한해서")
                node(slot, op, src, 3, 5, scope=scope)
            elif op == "lo":
                x = param(3, "상한") + word(unit)
                add(
                    which
                    + " "
                    + pick(
                        f"최대 {x}까지만 인정|상한은 {x}|{x}까지만 쳐 주고|아무리 많아도 {x}까지로 제한|{x}까지만 반영|최대 {x}로 제한하고|{x}을 넘겨도 거기까지만 인정|많아도 {x}으로 계산"
                    )
                )
                node(slot, op, src, 3, scope=scope)
            else:
                x = param(3, "하한") + word(unit)
                add(
                    which
                    + " "
                    + pick(
                        f"최소 {x}는 보장|하한은 {x}|적어도 {x}로 인정|아무리 적어도 {x}로 쳐 줘|최소 {x}로 올려서|낮으면 {x}까지 올려 주고|최소한 {x}부터 인정"
                    )
                )
                node(slot, op, src, 3, scope=scope)
            return slot

        kind = rng.random()
        if kind < 0.09:
            node(15, "reject")
            add(
                pick(
                    "타이머 맞추고 쉬는 시간에 알림 줘|달력을 만들고 다음 주 일정을 등록해|차례대로 제비뽑기 하고 싶어|"
                    "점수판에서 상대랑 승패를 가리고 싶어|가게 재고를 빼고 더하다가 되돌려 줘|스톱워치가 필요해|"
                    "명단에서 중복 빼고 남은 사람을 뽑아줘|준비물 체크리스트|랜덤으로 골라줘|사진을 찍고 문자 보내줘|"
                    "오늘 날씨를 확인하고 싶어|가위바위보|이름만 적고 지울래|더 예쁘게 해 줘|아무거나|"
                    "주사위를 굴리고 승자를 정할래|지도에서 근처 카페 찾아줘|어제 기록을 삭제해|할 일 목록 만들어 줘"
                )
            )
        elif kind < 0.35:
            node(15, "calculate")
            unit = "금액"
            src = 0
            if chance(0.23):
                node(0, "input", unit="보유량")
                node(1, "input", unit="소요량")
                node(7, "floorDiv", 0, 1)
                add(
                    pick(
                        "가지고 있는 양과 하나에 필요한 양으로|남은 재료랑 개당 소요량으로|재료 보유량과 한 개에 드는 양으로"
                    )
                )
                add(
                    pick(
                        "몇 개까지 만들 수 있을까|최대한 몇 개가 나올까|만들 수 있는 개수"
                    )
                )
                if chance(0.7):
                    node(13, "mul", 7, 1)
                    node(14, "sub", 0, 13)
                    add(pick("남는 양도|남은 재료도|찌꺼기는 얼마나 생기는지도|잔량도"))
            else:
                node(0, "input", unit="단가" if chance(0.5) else "금액")
                add(
                    pick(
                        "가격을 입력하고|가격에|한 개 가격에|티켓 한 장 가격으로|단가를 넣고|원래 금액에서|상품 가격을 적으면|제품 가격에|원가에|정가에서|가격을 바꿔가며"
                    )
                )
                if chance(0.25):
                    node(1, "input", unit="수량")
                    node(7, "mul", 0, 1)
                    src = 7
                    add(
                        pick(
                            "개수를 곱한 뒤|수량을 곱해서|몇 개 사는지로 총액을 내고|수량도 적고"
                        )
                    )
                mode = pick("share|capacity|share|capacity|balance|plain")
                if chance(0.7) or mode == "plain":
                    src = transform(src, "scalar")
                if mode == "share":
                    x = param(5, "인원", [2, 3, 4, 5, 6, 8, 10, 12, 15, 20])
                    node(13, "div", src, 5)
                    add(
                        pick(
                            f"{x}명이 똑같이 나누면 각자 얼마인지|{x}명이 나누어 내면 한 사람당 얼마|{x}명이서 더치페이|{x}명으로 나눈 1인당 금액|{x}명이 균등 분담할 돈|{x}명이 공평하게 나눠 낼 금액"
                        )
                    )
                elif mode in ("capacity", "balance"):
                    b = param(
                        5,
                        "예산",
                        [5000, 10000, 15000, 20000, 30000, 50000, 100000, 200000],
                    )
                    if mode == "capacity":
                        node(13, "floorDiv", 5, src)
                        add(
                            pick(
                                f"{b}원으로 몇 개까지 살 수 있을까|예산 {b}원 안에서 최대 몇 장|가진 돈 {b}원 내에서 살 수 있는 개수|{b}원어치 최대로 몇 개 살 수 있는지|{b}원에 최대 수량"
                            )
                        )
                    else:
                        node(13, "sub", 5, src)
                        add(
                            pick(
                                f"{b}원에서 남는 돈|예산 {b}원 대비 잔액|{b}원 중 남은 금액"
                            )
                        )
                else:
                    add(pick("최종 얼마야|결제할 가격|실제 금액|얼마 내야 할지"))
        else:
            grouped = chance(0.35)
            scope = "group" if grouped else "all"
            node(15, "append")
            if chance(0.085):
                node(15, "toggle")
                node(2, "done", scope="row", unit="완료")
                node(11, "count", scope=scope)
                node(12, "sum", 2, scope=scope)
                add(
                    pick(
                        "집안일을 적고|숙제 목록에서|할 일을 기록해|과제를 정리하고|준비물을 하나씩|주문 건마다"
                    )
                )
                add(
                    pick(
                        "끝날 때마다 체크하고|완료 여부를 바꿔가며|한 일에 표시해서|끝낸 걸 체크해|완료한 것에 표시하고"
                    )
                )
                if grouped:
                    add(pick(group))
                add(
                    pick(
                        "전체 개수와 완료 개수|총 몇 개에 몇 개 끝냈는지|전체랑 끝난 수를 같이|할 일 수와 한 일 수"
                    )
                )
            else:
                unit = choose(list(attr))
                src = 0
                raw = pick(attr[unit])
                if chance(0.285):
                    op = pick("mul|mul|mul|sub|add|div")
                    unit = "금액"
                    x, y, phrase = {
                        "mul": (
                            "단가",
                            "수량",
                            "단가와 수량으로 금액|가격과 개수로 금액|가격에 수량을 곱한 값|한 개 가격과 몇 개인지|개당 가격과 판매량|한 개에 얼마인지와 개수|단가랑 수량|가격과 산 개수로 지출|개수와 단가로 비용|단가에 개수를 곱해서",
                        ),
                        "add": (
                            "금액",
                            "비용",
                            "가격과 배송비를 합친 값|월세와 관리비를 더한 비용|요금에 추가 비용을 더한 금액|가격과 부대 비용을 합쳐서",
                        ),
                        "sub": (
                            "판매가",
                            "원가",
                            "판매가에서 원가를 뺀 이익|매출과 비용으로 순이익|매출에서 비용을 제하고|수입에서 지출을 뺀 금액|판매가와 원가로 마진",
                        ),
                        "div": (
                            "총액",
                            "인원",
                            "총액을 인원으로 나눠 1인당 비용|비용을 사람 수로 나눈 값|비용과 인원으로 한 사람 몫",
                        ),
                    }[op]
                    node(0, "input", scope="row", unit=x)
                    node(1, "input", scope="row", unit=y)
                    node(7, op, 0, 1, scope="row")
                    raw = pick(phrase)
                    src = 7
                else:
                    node(0, "input", scope="row", unit=unit)
                add(
                    pick("각각의 |매일 |여러 번 |건별 |사람들의 |항목마다 |한 번씩 |")
                    + raw
                    + pick(
                        " 기록해서| 적을 때| 모아서| 적어 두고| 하나씩 입력해| 쌓아 놓고| 기록을 남겨| 모을 때| 내역에서|"
                    )
                )
                if unit == "금액" and chance(0.28):
                    src = transform(src, "row")
                after = chance(0.065)
                if not after and chance(0.27):
                    src = clip(src, "row", 9, unit)
                if chance(0.51):
                    op = pick("ge|ge|le|le|gt|lt")
                    subj = src if src == 0 or chance(0.75) else 0
                    x = param(4, "기준") + word(unit)
                    add(
                        ("처음 입력한 값이 " if subj != src else "")
                        + x
                        + pick(sign[op])
                        + pick(
                            " 기록만| 것만 골라| 경우만| 항목만| 사람만| 것들만| 건들만| 것만 대상으로| 것만|"
                        )
                    )
                    node(10, op, subj, 4, scope="row")
                if grouped:
                    add(pick(group))
                op = pick("sum|mean|sum|mean|min|max|count") if not after else "sum"
                if op == "count" and src != 0 and g[10]["op"] == "none":
                    op = "sum"
                node(11, op, *(() if op == "count" else (src,)), scope=scope)
                add(pick(metrics[op]))
                if after:
                    if grouped:
                        continue
                    clip(11, "scalar", 13, unit, True)
                elif chance(0.25):
                    other = choose([k for k in metrics if k != op])
                    node(12, other, *(() if other == "count" else (src,)), scope=scope)
                    add(
                        pick("그리고 |또 |이랑 |하고 |와 함께 ")
                        + pick(metrics[other])
                        + pick("도|까지| 같이|")
                    )
                elif (
                    op == "sum"
                    and not grouped
                    and g[5]["op"] == "none"
                    and chance(0.38)
                ):
                    budget = param(
                        5, "예산", [300, 500, 1000, 5000, 10000, 20000, 50000, 100000]
                    )
                    node(13, "sub", 5, 11)
                    add(
                        pick(
                            f"그리고 예산 {budget}에서 남은 금액도|목표 {budget}까지 남은 양도|한도 {budget}에서 얼마나 남는지도|{budget} 중 잔액도"
                        )
                    )
        assert all(
            all(j < k and g[j]["op"] != "none" for j in x["args"])
            for k, x in enumerate(g)
        )
        if any(pair <= labels(g) for pair in HOLD):
            continue
        if chance(0.19):
            rng.shuffle(clauses)
        text = (
            pick(prefix) + " " + pick(" |. |, | ").join(clauses) + " " + pick(ending)
        ).strip()

        def bind(m, g=g):
            i = int(m.group(1))
            g[i]["at"] = len(tokens(m.string[: m.start()]))
            return m.group(2)

        while "@" in text:
            text = re.sub(r"@(\d+):([0-9]+)@", bind, text, count=1)
        ts = tokens(text)
        if not ts or len(ts) > 48:
            continue
        assert all("at" not in x or ts[x["at"]] == str(x["value"]) for x in g)
        count += 1
        yield text, g
