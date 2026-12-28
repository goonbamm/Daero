"""Contextual Korean variants of training programs with occurrence-aligned numbers."""

import random
import re

from corpus import HOLD, labels, stream, tokens

# Local, order-preserving paraphrases. The original program supplies all operators,
# field roles and values. Never invent a numeric argument when adding context.
PHRASES = {
    "기록해서": "차곡차곡 적어 뒀다가|그때그때 남겨서|잊기 전에 적어 두고",
    "적을 때": "잊지 않게 써 둘 때|하나하나 적다 보면|그날그날 기록할 때",
    "쌓아 놓고": "그동안 적어 온 걸 모아|꾸준히 모아 두고",
    "하나씩 입력해": "하나씩 써 두려고 해|생길 때마다 적을 거야",
    "모아서": "흩어져 있는 걸 모아서|한데 모아 놓고",
    "처음 입력한 값이": "조정하기 전 원래 값이|처음에 적은 수치가",
    "최종 결과에": "다 계산하고 나서 마지막 숫자에|결과가 나온 다음에",
    "합산한 뒤": "전부 합친 뒤에만|합계를 먼저 구한 다음",
    "한 건당": "각 건마다 따로|기록 한 건에|한 번 기록할 때마다",
    "기록마다": "기록 하나하나에|건마다 따로|기록별로 각각",
    "까지만 인정": "까지만 쳐 주기로 했어|까지만 인정하기로 했거든",
    "까지만 반영": "까지만 쳐 줘|까지만 계산에 넣고",
    "까지만 쳐 주고": "까지만 인정해 주고|까지만 반영하는 식으로",
    "을 넘겨도 거기까지만 인정": "이 넘더라도 거기까지만 쳐 주기로 했어",
    "는 보장": "는 무조건 보장|보다 적으면 그만큼으로 올려 줘",
    "미만은 제외하고": "에 못 미친 건 빼고|보다 낮은 건 빼고",
    "초과는 빼고": "보다 큰 건 빼고|을 넘긴 건 빼고",
    "이상인": "이거나 더 큰|보다 작지 않은",
    "이하인": "이거나 더 작은|을 넘지 않은",
    "보다 높은": "을 넘어선|보다 더 큰",
    "보다 작은": "에 못 미치는|보다 더 낮은",
    "기록만": "기록들만 추려서|기록에 한해서",
    "경우만": "경우에 한해서|경우만 골라서",
    "것만 골라": "것만 따로 뽑아서|것만 남겨서",
    "사람별로": "한 명씩 따로|각 사람마다|사람에 따라 나눠서",
    "종류별로": "종류끼리 묶어서|각 종류마다",
    "팀별로": "같은 팀끼리 묶어서|팀마다 따로",
    "품목별로": "같은 품목끼리 나눠서|품목마다 따로",
    "날짜별로": "날짜 단위로 묶어서|날마다 따로",
    "그룹별로": "그룹마다 나눠서|같은 그룹끼리",
    "분류마다": "분류별로 나눠서|같은 분류끼리 묶어서",
    "합계": "합산 결과|다 더한 값|전체를 합친 수치",
    "총합": "전부 합한 값|전부 합치면 얼마나 되는지",
    "평균값": "평균으로 보면 어느 정도인지|평균을 내면 얼마인지",
    "최댓값": "그중 제일 큰 값|가장 높은 수치",
    "최솟값": "제일 낮은 수치|그중 가장 작은 값",
    "몇 건인지": "모두 몇 건이나 되는지|건수가 어떻게 되는지",
    "가격을 입력하고": "얼마인지 적어 두고|가격부터 넣어 보고",
    "단가를 넣고": "한 개당 얼마인지 써 놓고|개당 가격을 먼저 적고",
    "수량을 곱해서": "개수만큼 곱한 다음|수량을 곱해 총액을 내고",
    "원가를 뺀 이익": "원가를 제하고 실제로 남은 돈|원가를 빼서 얼마가 남는지",
    "할인받은 후": "싸게 산 다음에|할인을 먼저 받아서",
    "더 붙여서": "만큼 더 얹어서|추가로 붙인 다음에",
    "차감하고": "덜어 내고|빼 주고 나서",
    "균등 분담할 돈": "똑같은 금액으로 나눠 낼 몫|같이 분담할 때 각자 낼 돈",
    "각자 얼마인지": "내 몫이 얼마인지|각자 얼마씩 내야 할지",
    "총액을 인원으로 나눠": "총액을 참여한 사람 수만큼 나눠서",
    "살 수 있는 개수": "몇 개까지 살 수 있는지|살 수 있는 최대 수량",
    "남는 돈": "쓰고 나서 남을 돈|얼마가 남는지",
    "남는 양도": "다 만들고 나면 얼마나 남을지도|쓰고 남는 분량도",
    "몇 개까지 만들 수 있을까": "최대로 몇 개나 만들 수 있어|몇 개까지 나올지",
    "완료 여부를 바꿔가며": "끝냈는지 아닌지 표시해 가면서|다 했는지 체크하면서",
    "전체 개수와 완료 개수": "몇 개 중 몇 개를 끝냈는지|전체 건수랑 처리한 건수",
    "알고 싶어": "알 수 있으면 좋겠어|알아보고 싶거든|알아야 하는데",
    "확인하고 싶어": "눈으로 바로 확인할 수 있을까|보고 싶거든",
    "계산해 줘": "좀 계산해 줄래|계산이 되려나|바로 계산 좀 해 줘",
}
MATCH = re.compile("|".join(map(re.escape, sorted(PHRASES, key=len, reverse=True))))
CONTEXT = ["잠깐만, 나 좀 도와줄래?", "아 맞다,", "지난번에 실수해서 이번에는 제대로 하려고 해.", "맨날 종이에 쓰다 보니까 헷갈려서 그러는데,", "매번 손으로 하긴 좀 번거롭더라.", "옆에서 친구가 물어봐서 말인데,", "다음 모임 전에 미리 알아두려고 해.", "출근길에 생각났는데,", "혼자 해 보다가 자꾸 헷갈려서 그래.", "요새 정신이 없어서 자꾸 틀리거든.", "급한 건 아닌데 이거 좀 봐 줘.", "동료한테도 나중에 설명하려고 하는데,", "이번에 처음 맡은 일이라서 그래.", "지금 잠깐 짬이 나서 정리하고 싶은 게 있어.", "그 있잖아, 음,", "내가 궁금한 게 뭐냐면", "지난달부터 신경 쓰이는 게 있는데", "아, 그러니까 말이야,"]
AFTER = ["그때마다 다시 하기 힘들어서 그래.", "내가 머릿속으로 하면 자꾸 틀리거든.", "매번 같은 방식으로 쓸 생각이야.", "바쁠 때에도 바로 알 수 있으면 좋겠어.", "값은 그때그때 달라질 수도 있어.", "아무튼 이게 제일 궁금해.", "대충 말해도 이해가 될까?", "나중에 또 쓰려고.", "한번 도와줄 수 있어?", "그렇게 할 수 있을까?", "부탁할게.", "그런 식이면 돼.", "이거 가능해?"]


def numeric_positions(words):
    return [i for i, token in enumerate(words) if token[0].isdigit()]


def augment(n=18048, seed=4541):
    rng = random.Random(seed + 197)
    pick = rng.choice

    def rewrite(m):
        phrase = m.group()
        return pick(PHRASES[phrase].split("|")) if rng.random() < 0.59 else phrase

    for original, nodes in stream(n, seed):
        src = tokens(original)
        body = MATCH.sub(rewrite, original)
        if rng.random() < 0.28:
            filler = pick([" 음, ", " 어... ", " 그, ", " 저기, ", " 그러니까 ", " "])
            body = body.replace(pick([", ", ". "]), filler, 1)
        prefix = pick(CONTEXT) if rng.random() < 0.77 else ""
        if rng.random() < 0.17:
            # A time of day unrelated to the computation. It may repeat a literal.
            hours = [v["value"] for v in nodes if "at" in v and 1 <= v["value"] <= 12]
            hour = pick(hours) if hours and rng.random() < 0.55 else rng.randint(1, 12)
            prefix = pick(
                [
                    f"아까 {hour}시에 얘기하다 생각났는데,",
                    f"오늘 {hour}시에 나가기 전에 미리 물어볼게.",
                    f"내일 {hour}시 약속이 있어서 지금 알아보려 해.",
                ]
            )
        suffix = pick(AFTER) if rng.random() < 0.54 else ""
        # Trimming context first retains every requested behavior and literal.
        text = " ".join(filter(None, (prefix, body, suffix)))
        if len(tokens(text)) > 48:
            text = " ".join(filter(None, (prefix, body)))
        if len(tokens(text)) > 48:
            prefix = ""
            text = body if len(tokens(body)) <= 48 else original

        dst = tokens(text)
        old = numeric_positions(src)
        new = numeric_positions(dst)[len(numeric_positions(tokens(prefix))) :]
        assert [src[i] for i in old] == [dst[i] for i in new]
        occurrences = dict(zip(old, new))
        for v in nodes:
            if v["op"] == "fixed":
                v["at"] = occurrences[v["at"]]
                assert dst[v["at"]] == str(v["value"])
        assert 0 < len(dst) <= 48
        assert not any(pair <= labels(nodes) for pair in HOLD)
        yield text, nodes
