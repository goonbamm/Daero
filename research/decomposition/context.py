"""Alternate, contextual phrasings. This stream never sees evaluation files."""

import random
import re
from corpus import examples, HOLD


def contextual(n=23040, seed=941):
    r = random.Random(seed)
    pick = r.choice

    def a(options):
        return pick(options.split("|"))

    def chance(p=0.5):
        return r.random() < p

    def mention(tag, phrases):
        tags.update(tag.split())
        parts.append(a(phrases))

    def literal(name, kind="small"):
        if chance(0.28):
            return a("정한 |원하는 |설정한 |입력할 ")
        values = {
            "small": [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 21, 30],
            "money": [5000, 10000, 20000, 35000, 80000, 100000],
            "percent": [5, 10, 15, 20, 25, 30],
            "n": [2, 3, 10, 20, 30, 50, 60, 80, 100, 120, 500, 1000],
        }
        value = pick(values[kind])
        while value in numbers.values():
            value += 1
        numbers[name] = value
        return str(value)

    stream = examples(n, seed + 1)
    count = 0
    while count < n:
        tags = set()
        parts = []
        numbers = {}
        concept = r.random()
        context = a(
            "오늘|동네에서|나중에|내일|바빠서|작은|우리 집에서|다음 주|친구들끼리|우리 회사에서|엄마가|학급에서|우리 동아리에서|부모님이|주말에|동료들과|나랑 동생이|친구랑|조카가|내가|방과 후에|아이가|요즘|금요일마다|한동안|자꾸|가족들이랑|여행 가서|매일 아침|혼자|"
        )
        if concept < 0.27:
            text, labels, numbers = next(stream)
            parts = [text]
            tags = set(labels)
        elif concept < 0.43:
            tags.update(["rows", "append", "name"])
            what = a(
                "아이들|장비|약속|참석자|친구|사람|팀원|발표자|읽고 싶은 책|준비물|주문|댓글|손님|문제|종목|메뉴|물건|카드|업무|번호|질문|작업|할 거리|집안일|숙제|목록|선물|행사 참가자"
            )
            parts.append(
                a(
                    f"{what}이 많아서 헷갈려|{what}이 몇 개 있어|{what}을 하나씩 적어 두려 해|여러 {what} 중에서|다 같이 {what}을 모았어|각자 {what}을 내서|{what}들을 정리 중이야"
                )
            )
            if chance(0.5):
                if chance(0.7):
                    mention(
                        "draw",
                        "앞에서 뽑은 건 다시 안 나오게 하나씩 뽑고|매번 한 명씩 추첨해서 당첨된 사람은 제외하고|겹치지 않게 랜덤으로 하나씩 고르고|한 번 나온 건 빼고 하나씩 뽑는 거야|무작위로 하나씩 뽑고 뽑힌 건 다음에 안 나오게|제비를 하나씩 뽑아서 같은 게 또 걸리지 않게|한 장씩 무작위로 골라서 이미 나온 건 제외하고|순서 없이 하나 뽑을 때마다 후보에서 빼서",
                    )
                else:
                    mention(
                        "shuffle",
                        "무작위 순서를 만들고|순서를 한 번에 섞어서|다 같이 순서를 공평하게 정할래",
                    )
            else:
                mention(
                    "done toggle",
                    "다 한 걸 체크해서|완료했는지 구분하고|처리했으면 표시하고|이미 챙긴 것과 안 챙긴 걸 구별하고|끝낸 건 표시해 두고|하나씩 마칠 때마다 확인하고|마친 걸 표시했다가 되돌리기도 하고|한 것과 안 한 것을 나누고|했는지 안 했는지 헷갈려서",
                )
                if chance(0.49):
                    mention(
                        "pending",
                        "아직 남은 것만 보고 싶어|빠뜨린 것만 보고 싶어|미완료 항목만 묶어서|덜 한 것만|아직 처리하지 못한 게 뭔지|남아 있는 것만 따로|아직 안 한 일만|해야 하는 것만 골라서",
                    )
            if chance(0.48):
                mention(
                    "unique",
                    "실수로 같은 걸 두 번 넣지 않게|같은 이름이 중복되면 거절하고|목록에 같은 건 하나만|중복 입력은 안 되게|이미 있는 이름은 건너뛰고|한 사람당 한 번만 등록되게|같은 게 또 들어가지 않게",
                )
            if chance(0.49):
                mention(
                    "count",
                    "지금 몇 명인지도|남은 개수도|몇 개 남았나 궁금해|남은 인원도|총 몇 명인지|전부 몇 개인지도|몇 명 남았는지도",
                )
        elif concept < 0.65:
            tags.update(["rows", "append", "value"])
            what = a(
                "달린 거리|쓴 비용|판매량|점수|시간|가격|금액|비용|용돈|무게|기록|물품|상품|메뉴|매출|성과|온도|지출|기온|수량|구입한 것|공부량|운동량|숫자|높이|대기 시간|소요 시간|수치|영수증"
            )
            parts.append(
                a(
                    f"{what}이 계속 달라져|매번 {what}을 기록하고 있어|각자 {what}을 알려 줄 거야|여러 번 {what}을 적고 있어|그날그날 {what}을 모으는데|매번 {what}을 써두려고|각 {what}을 직접 적을 테니"
                )
            )
            if chance(0.5):
                category = a(
                    "팀|모둠|날짜|부서|그룹|요일|친구|이름|항목|가게|지역|품목|종류|거래처|행사|동아리|선수|반|공정|사람|주차|매장|지점|농장|창고|동네|개인"
                )
                mention(
                    "group groupBy",
                    f"{category}별로|각 {category}마다|{category}별|{category}마다|각각의 {category}에 대해|같은 {category}끼리 묶어서",
                )
            if chance(0.26):
                mention(
                    "name",
                    "이름을 각각 붙이고|물품 이름도 적고|항목명이랑 같이|내역도 남겨서",
                )
            if chance(0.20):
                mention(
                    "units product",
                    "개당 가격에 몇 개 샀는지도 반영해서|단가와 수량을 입력하면|종류마다 가격도 개수도 다른데|물건마다 단가랑 수량으로|각각 가격과 개수를 가지고",
                )
            if chance(0.35):
                if chance():
                    t = literal("upper", "n")
                    mention(
                        "upper",
                        f"{t}을 넘는 건 빼고|{t} 이하인 것들만|{t} 이내인 것만|{t}까지만|{t} 넘으면 제외해서|최대 {t}인 기록만",
                    )
                else:
                    t = literal("lower", "n")
                    mention(
                        "lower",
                        f"{t} 미만은 무시하고|{t} 이상인 값만|{t} 이상인 날만|{t}부터 그보다 큰 값들만|최소 {t}는 되어야 포함해",
                    )
            if chance(0.22):
                b = literal("budget", "money")
                mention(
                    "balance",
                    f"쓸 수 있는 돈이 {b}원인데 얼마 남았는지도|총 {b}원 중 잔돈이 얼마인지|예산에서 얼마나 남는지 예산은 {b}원이야|{b}원으로 시작했는데 얼마를 더 쓸 수 있을까",
                )
            for k in r.sample(
                ["sum", "sum", "mean", "max", "min", "count"], pick([1, 2])
            ):
                mention(
                    k,
                    {
                        "sum": "합치면 얼마인지|전부 합쳤을 때|합계도|총액을|총 몇인지|얼마나 썼나|누적 금액도",
                        "mean": "평균을 내고|평균이 얼마야|평균적으로 얼마나 되는지|평균만|평균을 알고 싶어",
                        "max": "가장 큰 값이랑|최고점도|최대가 얼마야|제일 큰 것",
                        "min": "최소값이랑|최저점|가장 작은 것|가장 낮은 것",
                        "count": "몇 번이었나|몇 건이나 되는지도|몇 개나 있는지",
                    }[k],
                )
        elif concept < 0.88:
            tags.update(["counter", "increase"])
            style = pick(["stock", "cycle", "sport", "sport", "simple", "simple"])
            if style == "sport":
                t = literal("goal")
                mention(
                    "opponent scoreOther victory winner",
                    f"{t}점 내기 시합이야|먼저 {t}점이 되면 이기는 게임인데|친구랑 {t}점까지 탁구를 치려고|두 팀 중 {t}점 먼저 따는 팀이 이겨|한쪽이 {t}점을 따면 끝나는 경기야|둘이서 {t}점제로 배드민턴을 쳐|누가 {t}점을 먼저 낼지 점수를 매길래",
                )
                if chance(0.5):
                    mention(
                        "leadTwo",
                        "두 점 이상 앞서야 승리야|두 점 차로 이겨야 하고|2점 이상 차이가 나야 끝나|듀스까지 갈 수도 있어|한 점 차면 계속해",
                    )
                else:
                    a1 = literal("turn")
                    mention(
                        "turn",
                        f"{a1}점마다 서브가 넘어가는데|{a1}점마다 다음 서브가 누군지|서브권을 {a1}점에 한 번씩 바꾸고|{a1}점마다 공격 순서를 바꿔",
                    )
            elif style == "stock":
                mention(
                    "decrease variable",
                    "재고를 관리하는데 들어오면 더하고 나가면 빼고|남은 양이 얼마나 되는지 입고와 출고를 정리하고|쓸 때마다 쓴 만큼 줄고 채우면 넣은 만큼 늘어나|수입과 지출을 잔고에 더하고 빼고|현재 가진 수량에서 받은 건 더하고 준 건 빼고",
                )
                if chance():
                    mention(
                        "nonnegative",
                        "부족할 때는 출고가 안 돼야 해|남은 수량을 초과할 수 없어|가진 것보다 더 뺄 수는 없어|0보다 작아지면 안 돼",
                    )
                else:
                    mention(
                        "history",
                        "지난 기록이 다 보이면 좋겠어|변동 내역이 보고 싶어|어떻게 달라졌는지도 보고 싶어|이전 기록을 남기고 싶어",
                    )
            else:
                if style == "cycle":
                    t1, t2 = literal("first"), literal("second")
                    mention(
                        "phase",
                        f"{t1}단과 {t2}단을 한 묶음으로 반복해|두 가지 동작을 각각 {t1}번 {t2}번씩 반복하는데|{t1}회는 A를 하고 다음 {t2}회는 B를 해|{t1}줄 짜고 {t2}줄은 다른 색으로 계속 반복해",
                    )
                else:
                    parts.append(
                        a(
                            "운동한 횟수를 세는 중인데|한 번씩 끝낼 때마다 몇 번째인지|오늘 몇 개 했는지|이번에 몇 단 떴는지|몇 바퀴째인지 세고 있어|하나 할 때마다 세고 싶어"
                        )
                    )
                if chance(0.6):
                    t = literal("period")
                    mention(
                        "period",
                        f"{t}개마다 한 묶음이야|{t}번 할 때마다 잠깐 쉬어|{t}번째마다 알려 줘|{t}회마다 바꿔야 해|매 {t}단마다 무늬를 넣어야 해",
                    )
                t = literal("goal", "n")
                if chance():
                    mention(
                        "balance",
                        f"하루 목표인 {t}까지 몇 번 더 해야 하는지|{t}개까지 남은 개수|{t}단까지 얼마나 남았는지|{t}회가 목표인데 몇 회 남았나",
                    )
                else:
                    mention(
                        "progress",
                        f"{t}가 목표인데 몇 퍼센트 했는지|목표 {t}까지 진행 상황을 비율로|전체 {t}회 중 진행률이 궁금해",
                    )
        else:
            tags.update(["formula", "price", "rate", "recalculate"])
            t = literal("rate", "percent")
            if chance():
                mention(
                    "discount",
                    f"가격을 {t}% 깎아 준대|할인 쿠폰 {t}%가 있어|{t}퍼센트 할인하는데|정가에서 {t}%를 빼 주면|할인율이 {t}프로야",
                )
            else:
                mention(
                    "markup",
                    f"가격에 세금이 {t}% 붙어|봉사료 {t}퍼센트가 더 들어|팁을 {t}% 더 줘야 해|부가세 {t}%를 더하면|수수료가 {t}프로야",
                )
            if chance():
                p = literal("people")
                mention(
                    "people share",
                    f"{p}명이 똑같이 내면 각자 얼마야|{p}명으로 나눠야 하는데|{p}명이서 분담하면|일인당 얼마인지 인원은 {p}명이야",
                )
            else:
                b = literal("budget", "money")
                mention(
                    "funds capacity whole remainder",
                    f"{b}원으로 몇 개나 살 수 있을까|가진 돈 {b}원에서 최대한 많이 사고 남는 돈도 궁금해|예산 {b}원 내에서 몇 개까지 가능해",
                )
        if any(pair <= tags for pair in HOLD):
            continue
        if chance(0.35):
            r.shuffle(parts)
        s = (
            context
            + " "
            + a(" |. |, | 그리고 | ").join(parts)
            + " "
            + a(
                "궁금해|도와줘|확인하고 싶어|이게 가능할까?|매번 계산하기 귀찮아|알고 싶거든|살펴보고 싶어|쉽게 확인할 수 있을까?|하나씩 바꿔 보면서 볼 수 있을까?|미리 알아보고 싶어|실수할까 봐 걱정이야|알려줘|||"
            )
        ).strip()
        if len(re.findall("[가-힣a-z]+|[0-9]+", s)) > 48:
            continue
        count += 1
        yield s, sorted(tags), numbers
