"""Generate input/target pairs. An integer output is a pointer into the input."""

import re
import random

# These pairs are never allowed to coexist even in a longer target.
EXCLUDED = (
    ("SUM", "MAX"),
    ("MEAN", "MIN"),
    ("GROUP", "GE"),
    ("UNIQUE", "DONE"),
    ("DELTA", "MEAN"),
    ("DISTINCT", "PICK"),
    ("ASC", "UNIQUE"),
    ("COUNT", "MIN"),
    ("TARGET", "MEAN"),
    ("DESC", "DONE"),
    ("LE", "MAX"),
    ("MUL", "CEIL"),
)


def held(tokens):
    return any(a in tokens and b in tokens for a, b in EXCLUDED)


def units(text):
    return re.findall(r"\d+(?:\.\d+)?|[가-힣a-zA-Z]", text.lower())


def examples(seed=527, size=44000):
    rng = random.Random(seed)
    choose = rng.choice

    def alt(s):
        return choose(s.split("|"))

    keys = "가게 카페 반 사람 이름 친구 학생 재료 기기 품목 제품 동네 날짜 장소 지점 식당 선수 과목 고객 도시 구역 공정 종류 팀 매장 강사 담당자 브랜드 작가 품종 시간대 요일 운동 활동 프로젝트 부서 코스 분야 상품 거래처 판매처 작물 메뉴 참가자 악기 도서 작품 구단 노선".split()
    quantities = "수량 금액 가격 시간 거리 길이 온도 기온 점수 체중 무게 높이 너비 농도 기분 수면시간 혈당 습도 수압 운동량 단가 매출 비용 칼로리 급여 판매량 대기시간 작업량 갯수 지출 소요시간 연습시간 공부시간 분량 횟수 독서량 진도 평점 걸음수 속도 수입 방문수 물 섭취량 수면 달리기 수익 수확량 이익 소음 밝기 채도 폭 농도 질량 두께 부피 깊이 만족도 압력 풍속 크기 판매액 사용량 마신양 잔량".split()
    texts = "일정 계획 목록 주문 준비물 명단 고객 이름 책 메모 일기 생각 할일 아이디어 할것 과제 재료 물건 가사 운동 목표 연락처 준비사항 상품 카드 영화 메뉴 지출내역 단어 사진명 음식 문구 글 문장 항목 노래 물품 장비 이름표 할거리 작업 일감 질문 예약 업무 집안일 장보기".split()

    def noun(choices):
        if rng.random() < 0.16:
            return "".join(
                chr(rng.randrange(44032, 55204)) for _ in range(rng.randint(2, 4))
            )
        return choose(choices)

    def num():
        return choose(
            [
                1,
                2,
                3,
                5,
                7,
                10,
                15,
                20,
                30,
                50,
                100,
                1000,
                30000,
                500000,
                rng.randint(1, 999),
            ]
        )

    def ptr(word):
        return ["@" + word, "$" + word]

    def f(t, w):
        return [t] + ptr(w)

    def variable(t, w):
        return [t + ":" + w]

    def action(keys):
        return sorted(keys, key=list(ops).index)

    ops = {
        "GROUP": "별로|마다|별|기준으로 나눠서|별 |별로 묶어|별로 따로",
        "GE": "이상|보다 작지 않은|부터|이상일 때만|이상인 것만",
        "LE": "이하|이하인|이하인 것만|까지의|이하일 때만",
        "UNIQUE": "중복은 막고|두 번 못 넣게|중복 없이|겹치면 거절하고|한 번씩만|같은 건 한 번만",
        "SUM": "합계|총합|합산|누적|총량|다 더한 값|총 얼마|모두 합쳐서|전부 더한 값",
        "MEAN": "평균|평균치|평균값|보통 얼마|평균도|산술 평균|평균이 얼마인지",
        "MAX": "최고|최대|가장 큰 값|가장 높은 값|최댓값|제일 많이|제일 큰 값|최대치",
        "MIN": "최소|최저|가장 작은 값|가장 낮은 값|가장 적은|최솟값|제일 작은 값|최소치",
        "COUNT": "개수|건수|몇 건|몇 개인지|횟수|총 몇 개|몇 번인지|기록 수|몇 번",
        "DELTA": "직전과 차이|지난번과 얼마나 달라졌는지|이전 대비 변화량|바로 전과 비교|이전 값과의 차이|직전보다 얼마나 늘었는지",
        "DISTINCT": "서로 다른 종류 수|중복 빼고 몇 개|고유 개수|몇 종류|서로 다른 개수",
        "ASC": "낮은 순|작은 순|오름차순|작은 것부터|빠른 순|낮은 것부터|적은 순",
        "DESC": "높은 순|큰 것부터|최근 순|내림차순|많은 순|큰 순|높은 것부터",
        "DONE": "완료 체크|처리한 건 표시|끝내면 체크|했는지 표시|완료한 것 구분|체크해서 지우기|완료 처리|끝낸 건 따로|체크리스트",
        "PICK": "무작위로 하나|하나 뽑기|랜덤으로 하나|추첨|하나 골라|하나만 뽑아|제비뽑기|뭐 할지 골라|한 명 뽑아|아무거나 하나",
        "FIRST": "돌아가며|다음 차례|순서대로 돌아가며|교대로|순환|번갈아|당번을 정해|번갈아서",
        "SHUFFLE": "순서를 섞어|랜덤 순서|무작위 순서|순서 섞기|무작위로 섞고|섞어서 나열",
        "CHART": "그래프|추이|그래프로|차트|막대그래프|변화를 한눈에|흐름",
        "LIMIT": "한도|예산|제한|넘지 않게|상한선",
        "TARGET": "목표|달성|목표까지|채우기|달성률|도달",
    }

    def join(ss):
        return alt("과 |이랑 |하고 |와 |, | 그리고 | 및 |에다 |랑 |도 ").join(ss)

    def note():
        return alt(
            " 기록해서 | 적고 | 입력해서 | 모아서 | 쓰면 | 기록하고 | 저장해 | | 측정해서 | 쌓아두고 | 적어 | 입력하고 | 체크하고 | 기록해 "
        )

    def measurement():
        key = noun(keys)
        w = noun(quantities)
        if key == w:
            return None
        group = rng.random() < 0.36
        reducer = rng.sample(
            ["SUM", "MEAN", "MIN", "MAX", "COUNT", "DELTA"], choose([1, 1, 1, 2, 2, 3])
        )
        if rng.random() < 0.12:
            reducer = []
        if not group and rng.random() < 0.26:
            reducer += ["CHART"]
        if rng.random() < 0.22:
            reducer += [choose(["ASC", "DESC"])]
        if group and not any(
            k in reducer for k in ["SUM", "MIN", "MAX", "MEAN", "COUNT", "DELTA"]
        ):
            reducer += ["COUNT"]
        if not group and rng.random() < 0.23:
            reducer += [choose(["LIMIT", "TARGET"])]
        idx = "I1" if group else "I0"
        number = str(num())
        pre = ""
        post = ""
        guarded = rng.random() < 0.22 and not {"LIMIT", "TARGET"}.intersection(reducer)
        if guarded:
            op = choose(["GE", "LE"])
            pre = number + alt("|원|점|개|분") + " " + alt(ops[op]) + " "
        if group:
            k = key + alt(ops["GROUP"])
            sent = choose(
                [
                    k + " " + w + note() + pre,
                    w + note() + pre + k + " ",
                    k + " " + pre + w + note(),
                ]
            )
            y = ["LOG"] + f("T", key) + f("N", w) + ["GROUP", "I0"]
        else:
            sent = choose([w + note() + pre, pre + w + note()])
            y = ["LOG"] + f("N", w)
        if guarded:
            y += [op, idx, "@" + number]
        desc = []
        for op in reducer:
            if op in ("LIMIT", "TARGET"):
                post = (
                    " "
                    + alt(ops[op])
                    + " "
                    + number
                    + alt("|원|분|개")
                    + alt(" 남은 양도|까지 남은|과 비교|까지 얼마나 남았는지")
                )
            else:
                desc.append(alt(ops[op]))
        for op in action(reducer):
            y += [op]
            if op != "COUNT":
                y += [idx]
            if op in ("LIMIT", "TARGET"):
                y += ["@" + number]
        return sent + join(desc) + post, y

    def items():
        n = noun(texts)
        fields = f("T", n)
        s = n
        actions = []
        if rng.random() < 0.44:
            actions += ["UNIQUE"]
        other = choose(
            [
                "PICK",
                "FIRST",
                "SHUFFLE",
                "DONE",
                "COUNT",
                "DISTINCT",
                "NONE",
                "NONE",
                "DONE",
                "PICK",
            ]
        )
        if other != "NONE":
            actions += [other]
        if other in ["PICK", "DONE", "SHUFFLE", "FIRST"] and rng.random() < 0.4:
            actions += ["COUNT"]
        if other == "PICK" and rng.random() < 0.15:
            actions += ["DISTINCT"]
        if other in ["DONE", "NONE", "COUNT"] and rng.random() < 0.45:
            date = alt("날짜|기한|마감일|예정일|일자|유통기한|날짜")
            s = join([n, date])
            fields += f("D", date)
            if rng.random() < 0.5:
                s += "와 시각"
                fields += f("H", "시각")
            actions += [choose(["ASC", "DESC"])]
        y = ["LOG"] + fields
        for op in action(actions):
            y += [op]
            if op in ("DISTINCT", "UNIQUE"):
                y += ["I0"]
            elif op in ("ASC", "DESC"):
                y += ["I1"]
        suffix = (
            join([alt(ops[k]) for k in actions])
            if actions
            else alt(
                "한눈에 보기|기억|목록으로|나중에 다시 확인|정리|다시 읽기|모아 보기|보관|찾아보기|리스트"
            )
        )
        return s + note() + suffix, y

    def implicit():
        domains = [
            (
                "지출|소비|쓴 돈|가계부|식비|생활비|용돈|지갑|카드값|돈을 얼마나|경비",
                "금액",
            ),
            (
                "운동시간|공부|독서 시간|공부한 시간|연습 시간|근무|읽은 시간|걸린 시간",
                "시간",
            ),
            ("물 마시기|물 섭취|물을 얼마나|몇 잔|마신 물|수분 섭취", "수량"),
            ("물건|재고|몇 개|상품 수|개수|수량|몇 번", "수량"),
            ("걸음|걸음수|걸음 수|만보|오늘 몇 보|걸은 걸음", "걸음"),
            ("읽은 책|하루에 몇 페이지|읽은 쪽|읽은 분량|페이지", "쪽수"),
        ]
        ds, l = choose(domains)
        n = str(num())
        mode = choose(["TARGET", "LIMIT", "SUM", "MEAN", "CHART"])
        phrase = alt(ds)
        if mode in ["TARGET", "LIMIT"]:
            b = (
                alt("예산|한도|넘지 않게|이내|안에서|넘기지 않")
                if mode == "LIMIT"
                else alt("목표|달성|채우기|까지 얼마나|만큼|도달")
            )
            s = choose(
                [
                    n + " " + b + " " + phrase,
                    phrase + " " + b + " " + n,
                    phrase + " " + n + alt("|분|개|원|잔") + " " + b,
                ]
            )
            return s + alt(" 남은 양| 얼마나 남았는지| 관리|"), [
                "LOG",
                "N:" + l,
                "SUM",
                "I0",
                mode,
                "I0",
                "@" + n,
            ]
        return phrase + note() + alt(ops[mode]), ["LOG", "N:" + l, mode, "I0"]

    def calc():
        a = noun(quantities)
        b = noun(quantities)
        if a == b:
            return None
        op = choose(["ADD", "SUB", "MUL", "DIV", "ABS", "RATE", "OFF"])
        expr = {
            "ADD": "합|더하면|합한 값|합쳐서|더한 결과",
            "SUB": "빼면|뺀 값|차감",
            "MUL": "곱|곱하면|곱한 값|곱셈|곱해서",
            "DIV": "나누면|나눈 값|나누기|나눈 결과",
            "ABS": "차이|얼마나 다른지|차이가 얼마",
            "RATE": "퍼센트|백분율|몇 프로|몇 퍼센트",
            "OFF": "할인|깎은 가격|할인가",
        }
        fields = f("N", a) + f("N", b)
        plan = {
            "ABS": ["SUB", "ABS"],
            "RATE": ["DIV", "HUNDRED", "MUL"],
            "OFF": ["ONE", "REF", "I1", "HUNDRED", "DIV", "SUB", "MUL"],
        }.get(op, [op])
        s = join([a, b]) + " " + alt(expr[op])
        if op == "SUB":
            s = a + "에서 " + b + "를 " + alt(expr[op])
        if op == "DIV":
            s = a + "을 " + b + "로 " + alt(expr[op])
        if op == "OFF":
            s = a + "에서 " + b + "만큼 " + alt(expr[op])
        suffix = []
        if rng.random() < 0.4:
            suf = choose(["CEIL", "ROUND", "FLOOR"])
            suffix = [suf]
            s += " " + alt(
                {
                    "CEIL": "올림|올려서|올림한 값",
                    "ROUND": "반올림|가까운 정수로",
                    "FLOOR": "버림|내림|소수점 버리고",
                }[suf]
            )
        y = (
            ["CALC"]
            + fields
            + ["REF", "I0"]
            + ([] if op == "OFF" else ["REF", "I1"])
            + plan
            + suffix
            + ["SHOW"]
        )
        return s + " " + alt(
            "바로 계산|구해줘|계산해|알려 줘|얼마야|계산기|보고 싶다"
        ), y

    def basic():
        p, a, b, expr = choose(
            [
                (
                    "더치페이|인당 얼마|똑같이 나눠|나눠 내|각자 얼마|분담|회비 나누기",
                    "총액",
                    "인원",
                    "DIV",
                ),
                (
                    "하루에 몇 쪽|하루에 얼마나|하루 분량|매일 몇 개|매일 몇 페이지",
                    "총량",
                    "일수",
                    "DIV CEIL",
                ),
                (
                    "한 개당 가격|하나 가격|단위당 가격|개당 얼마|단가 구하기",
                    "총액",
                    "수량",
                    "DIV",
                ),
                ("시급으로|알바비|하루 급여|일당|시간당 급여", "시급", "시간", "MUL"),
                ("넓이|직사각형 면적|가로 세로|바닥 면적", "가로", "세로", "MUL"),
                (
                    "가격이랑 수량|단가에 개수|모두 얼마인지|단가와 수량",
                    "단가",
                    "수량",
                    "MUL",
                ),
                ("연비|리터당 얼마나|연료 효율", "거리", "연료", "DIV"),
                (
                    "할인율|할인가|세일가|몇 퍼센트 할인|할인된 가격",
                    "정가",
                    "할인율",
                    "OFF",
                ),
                (
                    "몇 퍼센트인지|전체에서 차지하는|백분율|비중",
                    "부분",
                    "전체",
                    "DIV HUNDRED MUL",
                ),
                ("물건 팔면|마진|남는 돈|순이익", "판매가", "원가", "SUB"),
            ]
        )
        formula = (
            "REF I0 ONE REF I1 HUNDRED DIV SUB MUL"
            if expr == "OFF"
            else "REF I0 REF I1 " + expr
        )
        return alt(p) + alt(" 계산| 계산기| 알고 싶어| 구하기| 바로 확인|"), [
            "CALC",
            "N:" + a,
            "N:" + b,
        ] + formula.split() + ["SHOW"]

    def counter():
        if rng.random() < 0.48:
            return alt(
                "점수판|스코어|경기 점수|두 팀 점수|몇 대 몇|두 팀 득점|양 팀 점수"
            ), ["COUNTER", "N:우리", "N:상대"]
        n = noun(texts + keys)
        if rng.random() < 0.55:
            b = noun(texts + keys)
            if b == n:
                return None
            return join([n, b]) + alt(
                " 점수판| 각각 카운터| 각각 개수 세기| 각각 횟수 세기| 둘이 점수 대결"
            ), ["COUNTER"] + f("N", n) + f("N", b)
        return n + alt(
            " 세고 싶어| 하나씩 세기| 카운터| 개수를 세| 몇 번인지 세기| 누를 때마다 하나씩"
        ), ["COUNTER"] + f("N", n)

    def pairs():
        a = noun(keys)
        b = noun(texts)
        if a == b:
            return None
        return join([a, b]) + note() + alt(
            "둘 다 기억|한 줄로 저장|같이 보관|함께 저장|나중에 다시 읽기|둘을 같이 정리"
        ), ["LOG"] + f("T", a) + f("T", b)

    prefix = "|요즘 |우리 집에서 |동아리 |오늘부터 |직장에서 |운동할 때 |매일 |가끔 |이번 주 |친구들과 |업무 중에 |혼자 |학교에서 |가게를 운영하면서 |숙제를 하는데 |작업할 때 |그날그날 |매번 |내가 |자주 |간단히 |날마다 |지금 |아침마다 |오늘 |회사에서 |여행 가서 |집에 오면 |안녕 |기록이 헷갈려서 |작은 앱이 필요해 |"
    suffix = "| 하고 싶어| 좀 부탁해| 만들어 줘| 한눈에 보고 싶어| 쉽게 알 수 있을까| 해 주세요| 하고 싶어요| 하는 앱| 확인하려고 해| 도와줘| 하나 필요해| 보여줘| 알려줘| 할래| 보고 싶거든|이 궁금해|할 수 있으면 좋겠어| 볼 수 있어?|"
    count = 0
    while count < size:
        sample = choose(
            [measurement] * 8
            + [items] * 4
            + [implicit] * 2
            + [calc] * 3
            + [basic, counter, pairs]
        )()
        if not sample:
            continue
        text, tokens = sample
        if held(tokens):
            continue
        text = (alt(prefix) + text + alt(suffix)).strip()
        parts = units(text)
        y = []
        for t in tokens:
            if t[0] in "@$":
                k = units(t[1:])
                pos = [i for i in range(len(parts)) if parts[i : i + len(k)] == k]
                if len(pos) != 1:
                    break
                y.append(pos[0] + (len(k) - 1 if t[0] == "$" else 0))
            else:
                y.append(t)
        else:
            if len(parts) <= 78 and len(y) < 31:
                count += 1
                yield text, y
