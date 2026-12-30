"""Locked VM traces generated solely from the task criteria."""
import json
import sys

cases = []
single = [[v] for v in (23, 4, 19, 10, 36, 8)]
double = [[3, 12], [7, 15], [2, 0], [20, 4], [11, 17]]


def mean(x):
    return sum(x)/len(x) if x else 0


def add(text, fn, labels=None):
    rows = double if labels else single
    gold = []
    for j in range(1, len(rows)+1):
        batch = list(zip(*rows[:j]))
        gold.append(fn(*batch))
    cases.append(dict(id=f"M{len(cases)+1:02}", text=text, rows=rows, fields=["num"]*len(rows[0]),
                      outputs=["show", "show"], expected=gold, labels=labels))


add("인쇄소에서 하루에 남는 종이 무게를 기록해. 최근 나흘 평균이랑 역대 가장 많이 남은 무게를 비교하고 싶어.",
    lambda v: [mean(v[-4:]), max(v)])
add("낚시한 물고기 길이를 적을 때 전체 최저와 마지막 3마리의 평균이 궁금해.",
    lambda v: [min(v), mean(v[-3:])])
add("산책한 거리를 매일 남기려고 해. 합계는 전체 기록으로, 평균은 최근 2회만 써줘.",
    lambda v: [sum(v), mean(v[-2:])])
add("사격장 성적을 정리할 건데 최댓값은 최근 세 발로, 최솟값은 지금껏 쏜 걸 다 넣어 계산해 줘.",
    lambda v: [max(v[-3:]), min(v)])
add("텃밭에서 수확한 무게를 기록했을 때 10kg 미만인 횟수와 전체 무게 합계를 볼래.",
    lambda v: [sum(x<10 for x in v), sum(v)])
add("손님이 기다린 시간을 분으로 입력할게. 전체 평균과 10분 이상 걸린 건수 둘 다 표시해 줘.",
    lambda v: [mean(v), sum(x>=10 for x in v)])
add("매일 지출을 기록하고 평균은 19원 이하만 골라서, 합계는 금액 제한 없이 알려 줘.",
    lambda v: [mean([x for x in v if x<=19]), sum(v)])
add("오븐 온도를 재서 저장하고 싶어. 최고는 모든 기록에서 찾되 건수는 23도 초과인 날만 세어줘.",
    lambda v: [max(v), sum(x>23 for x in v)])
add("배송하는 동안 거리와 비용을 쌓을 거야. 거리 평균과 비용 합계가 궁금해.",
    lambda a,b: [mean(a),sum(b)], [["거리","이동거리"],["비용","배송비"]])
add("기상 관측 중 기온과 습도를 적으면 습도 최저, 기온 최고를 보여 줄래?",
    lambda a,b: [min(b),max(a)], [["기온","온도"],["습도"]])
add("가게 매출과 경비를 기록할 거야. 평균은 경비로 하고 최댓값은 매출로 보고 싶어.",
    lambda a,b: [mean(b),max(a)], [["매출","매출액"],["경비","비용"]])
add("매번 조회수와 좋아요를 입력할게. 합계는 좋아요 쪽, 평균은 조회수 쪽으로 정리해 줄 수 있어?",
    lambda a,b: [sum(b),mean(a)], [["조회수"],["좋아요","좋아요수"]])

assert len(cases) == 12
for case in cases:
    if "--requests" in sys.argv:
        case = {k:case[k] for k in ("id","text")}
    print(json.dumps(case,ensure_ascii=False))
