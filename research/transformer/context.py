"""Second-stage augmentation. Shift pointer targets when adding context."""

from corpus import examples, units, held
import random


def contextual(seed=2304, size=24000):
    rng = random.Random(seed)

    def a(words):
        return rng.choice(words.split("|"))

    intro = "요새 |평소에 |살다 보면 |친구들과 여행을 가는데 |아이랑 같이 |간단하게 |회사에서 일하다가 |주말마다 |집에서 지내면서 |한참 하다 보니까 |연습 중에 |따로 메모하기 불편해서 |동료들과 같이 |보통은 |까먹지 않게 |어떻게 하면 좋을지 모르겠어. |오늘부터 매일 |노트에 적고 있는데 자꾸 틀려. |운동하다 보면 |지금 동아리에서 |수업할 때 |학교에 있는데 |나중에 다시 보려고 |헷갈려서 그런데 |가계부처럼 |매번 손으로 계산하기 힘들어. |알아보기 편하게 |하루가 끝날 때마다 |우리 가족이 |요리할 때 |혼자서 |가끔 |이번 달부터 |전에 해 본 게 있는데 |"
    end = " 한 번에 보이면 좋겠어|할 수 있을까?|가 궁금하거든|만 알고 싶어|을 바로 확인하려고 해|을 같이 보여줬으면 해|를 알고 싶어|해 보면 어떨까|하는 게 귀찮아|하게 도와줄래|하는 앱 없나|하고 싶어. 가능해?|을 알아내려고요|가 필요해요|를 보고 싶어요|하는 게 목표야|하기 편하면 좋겠다|를 매번 체크하려고 해|은 얼마나 될까|는 어때?|가 항상 궁금했어|"
    shift = lambda y, n: [v + n if type(v) == int else v for v in y]

    def span(word):
        return [0, len(units(word)) - 1]

    def log():
        noun = a(
            "점수|가격|수입|비용|온도|기온|거리|실적|걸음수|체중|독서량|공부 시간|평점|횟수|대기 시간|연습 시간|무게|금액|길이|크기|수량|시간|분량"
        )
        key = a(
            "카페|동네|가게|이름|과목|사람|종목|모임|기기|제품|코스|팀|장소|요일|날짜"
        )
        group = rng.random() < 0.4
        left = key + a("별로 |마다 |별 |에 따라 |별로 나눠 | 단위로 ") if group else ""
        s = (
            left
            + noun
            + a("을|를|가|이|은|는|만|도|")
            + a(
                " 계속 기록할 건데 | 매번 적어두고 | 쌓이면 | 입력할 때마다 | 기록하면 | 재고 | 입력하면 | 얼마나 되는지 | 측정할 때 | 내가 적은 걸로 | 중에서 |의 | "
            )
        )
        y = (
            ["LOG"]
            + (["T"] + span(key) if group else [])
            + ["N"]
            + shift(span(noun), len(units(left)))
        )
        if group:
            y += ["GROUP", "I0"]
        idx = "I1" if group else "I0"
        if rng.random() < 0.3:
            op = rng.choice(["GE", "LE"])
            y += [op, idx, len(units(s))]
            s += (
                str(rng.randrange(2, 200))
                + a("점|개|원|분|")
                + (" 이상인 " if op == "GE" else " 이하인 ")
                + a("경우만 |것만 |걸로 |값만 |기록의 ")
            )
        terms = {
            "SUM": "다 합치면 얼마인지|총 얼마인지|누적 합계|다 더한 값|총합|총액|합계|합산한 결과",
            "MEAN": "평균|평균값|평균이 어떻게 되는지|보통 얼마인지|평균은 어느 정도인지|평균까지",
            "MAX": "최고|최대|가장 컸던 값|최댓값|제일 높은 값|가장 높았을 때",
            "MIN": "최저|최소|가장 작았던 값|최솟값|가장 낮은 값|제일 작은 값",
            "DELTA": "직전 기록과 차이|마지막 두 번의 차이|얼마나 달라졌는지|바로 전보다 얼마나 늘었는지",
            "COUNT": "개수|기록 수|횟수|몇 번인지|총 몇 건인지",
        }
        chosen = rng.sample(list(terms), rng.choice([1, 1, 2, 2, 3]))
        s += a("이랑 |도 보고 |와 |하고 | 그리고 | 또 |, ").join(
            a(terms[t]) for t in chosen
        )
        for t in terms:
            if t in chosen:
                y += [t] + ([] if t == "COUNT" else [idx])
        if not group and rng.random() < 0.28:
            s += a("도 그래프로|도 추이로|과 변화 그래프|, 차트")
            y += ["CHART", idx]
        return s, y

    def lists():
        noun = a(
            "친구들|참가자|학생|팀원|이름|사람|멤버|선수|영화|음식|점심 메뉴|저녁 메뉴|후보|노래|번호|제품|할 일|물건|준비물|할일|업무|일정|약속|메모|생각|재료|일기|내용|단어|문장|예약|오늘 할 일"
        )
        s = (
            noun
            + a("들을|들을 쭉|을|를|이|가|만|도|")
            + a(
                " 적어 놓고 | 입력하면 | 모아두고 | 추가해서 | 적을 때마다 | 정리해서 | 중에 | 중에 한 번 | 있는데 | 생각날 때마다 | 기록해 두고 | "
            )
        )
        y = ["LOG", "T"] + span(noun)
        if rng.random() < 0.27:
            s += a("똑같은 건 빼고 |중복 없이 |겹치지 않게 |한 번만 입력되게 하고 ")
            y += ["UNIQUE", "I0"]
        wanted = a("PICK|SHUFFLE|FIRST|DONE|COUNT|NONE|NONE")
        if wanted != "NONE":
            y += [wanted]
        opts = {
            "PICK": "랜덤으로 뽑기|딱 하나 골라주는 것|무작위로 한 명 뽑기|한 명만 뽑기|제비뽑기|추첨|하나 대신 골라주기|하나를 랜덤으로|한 명을 골라",
            "SHUFFLE": "순서를 무작위로|순서를 섞는 것|발표 순서 섞기|무작위로 섞기|랜덤 순서",
            "FIRST": "돌아가면서 하기|돌아가며 한 명씩|누구 차례인지|다음 순번|다음 사람|당번을 번갈아 하기",
            "DONE": "다 한 건 체크|완료하면 표시|끝낸 일과 남은 일 구분|한 일 표시|하나씩 체크|끝난 건 지우기|완료 여부|완료한 건 따로",
            "COUNT": "몇 개인지|개수가 얼마인지|전부 몇 명인지|몇 번인지|개수",
            "NONE": "한눈에 확인|잊어버리지 않게 저장|나중에 쭉 보고 싶어|남겨 놓기|모두 다시 읽기|리스트로 정리|기억해 두기|모아 놓기|정리하고 싶어",
        }
        return s + a(opts[wanted]), y

    def reject():
        return a(
            "오늘 날씨는 어때|사진 찍어서 읽어줘|기분이 별로야|재미있는 이야기|친구에게 보내|내일 출근하기 싫어|점심을 먹으러 가자|운동해야겠다|음악을 틀어줘|그림 그려줘|어디로 갈까|여행 가고 싶어|추천해 줘|노래 불러|난 모르겠어|재미있게 놀고 싶어|불을 꺼 줘|지도에 표시|문자 보내기|알림이 필요해|번역해줘|사랑해|심심해|배가 고파|잠이 안 와|어떻게 지내|하늘이 맑아|길을 잃었어|내가 잘하고 있는지 모르겠어"
        ), []

    count = 0
    stream = examples(seed + 10, size * 2)
    while count < size:
        q = rng.random()
        if q < 0.45:
            s, y = next(stream)
        elif q < 0.68:
            s, y = log()
        elif q < 0.91:
            s, y = lists()
        else:
            s, y = reject()
        if held(y):
            continue
        prefix = a(intro) if rng.random() < 0.9 else ""
        text = prefix + s + (a(end) if rng.random() < 0.8 else "")
        if len(units(text)) < 79:
            yield text, shift(y, len(units(prefix)))
            count += 1
