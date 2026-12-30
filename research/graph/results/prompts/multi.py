"""Input traces and executable oracles. No access to any planner or capture."""
import json
import sys

cases = []
nums = [[v] for v in (18, 7, 11, 10, 0, 29)]
named = [["북", 9], ["남", 21], ["북", 30], ["남", 15], ["동", 12]]
products = [["철", 8, 3], ["납", 17, 1], ["철", 5, 2], ["납", 9, 2], ["철", 2, 0]]

def add(text, rows, outputs, fn):
    fields = ["num" if isinstance(x,int) else "time" if ":" in x else "text" for x in rows[0]]
    expected = [fn(rows[:i]) for i in range(1,len(rows)+1)]
    cases.append(dict(id=f"M{len(cases)+1:02}",text=text,rows=rows,fields=fields,outputs=outputs.split(),expected=expected))

def flat(rows):
    return [r[0] for r in rows]

def avg(vals):
    return sum(vals)/len(vals) if vals else 0

def by(rows, stats):
    return [[key,*stats([r[1] for r in rows if r[0]==key])] for key in dict.fromkeys(r[0] for r in rows)]

add("출근 버스를 기다린 시간을 매번 기록해 두자. 제일 짧게 기다린 날과 제일 오래 기다린 날이 각각 몇 분이었지?",nums,"show show",lambda r:[min(flat(r)),max(flat(r))])
add("커피 생두 무게를 쟀을 때마다 적을래. 합계랑 평균 둘 다 계속 갱신해 줘.",nums,"show show",lambda r:[sum(flat(r)),avg(flat(r))])
add("온실 구역별로 습도를 모으고 구역별 평균과 최저를 처음 적은 구역부터 표로 정리해 줘.",named,"table",lambda r:[by(r,lambda a:[avg(a),min(a)])])
add("지점별로 반품 비용을 쌓아서 표에 건수, 합계를 등록 순으로 두고 전체 비용도 따로 알려줘.",named,"table show",lambda r:[by(r,lambda a:[len(a),sum(a)]),sum(x[1] for x in r)])
add("원료별로 들여온 단가와 수량을 적으면 표에 원료별 매입액 합계랑 가중평균 단가를 처음 나온 순으로 줘.",products,"table",lambda r:[[[k,sum(p*q for a,p,q in r if a==k),sum(p*q for a,p,q in r if a==k)/sum(q for a,p,q in r if a==k)] for k in dict.fromkeys(a for a,p,q in r)]])
add("도서관에 기증된 책을 매번 몇 권인지 기록해. 10권 이상 받은 날만 건수와 합계를 보여 주면 좋겠어.",nums,"show show",lambda r:[sum(n>=10 for n in flat(r)),sum(n for n in flat(r) if n>=10)])
add("과녁 점수 적는 판에서 마지막 두 발의 평균, 그리고 지금까지의 최고 점수가 궁금해.",nums,"show show",lambda r:[avg(flat(r)[-2:]),max(flat(r))])
add("매일 포장한 수량을 적으면서 목표 50개까지 부족한 개수랑 목표를 넘긴 초과분을 실시간으로 확인할래.",nums,"show show",lambda r:[max(50-sum(flat(r)),0),max(sum(flat(r))-50,0)])
add("마다가스카르 기부 행사야. 낸 사람 이름이랑 금액을 적고, 총액하고 서로 다른 기부자가 몇 명인지 알려 줘.",named,"show show",lambda r:[sum(x[1] for x in r),len(set(x[0] for x in r))])
def mins(t):
    h,m=map(int,t.split(":"))
    return 60*h+m
def shifts(rows):
    spans=[(mins(b)-mins(a))%1440 for a,b in rows]
    return [sum(spans),max(spans)]
add("관측 시작과 종료 시각을 적을래. 자정을 지나기도 하는데 총시간과 최장 관측 시간을 분으로 보여줘.",[["22:45","00:22"],["04:05","04:45"],["16:00","19:00"],["23:47","01:05"]],"show show",shifts)
add("날마다 매출이랑 경비를 기록해서 순수익의 누적 합계, 하루 평균을 보고 싶어.",[[25,12],[10,12],[11,10],[12,0],[39,3]],"show show",lambda r:[sum(a-b for a,b in r),avg([a-b for a,b in r])])
add("방문 기록에 지역과 이동거리를 입력할 거야. 지역별 합계와 건수를 합계 큰 순으로 표에 줄 세워 줘.",named,"table",lambda r:[sorted(by(r,lambda a:[sum(a),len(a)]),key=lambda row:-row[1])])
assert len(cases)==12
for case in cases:
    if "--requests" in sys.argv:
        case={k:case[k] for k in ("id","text")}
    print(json.dumps(case,ensure_ascii=False))
