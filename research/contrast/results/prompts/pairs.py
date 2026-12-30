"""Post-freeze questions and reference behavior. Not imported by any predictor."""
from statistics import mean
import json
import sys

def emit(i,text,fields,inputs,left,right):
    for suffix,(cue,kind,fn) in zip('ab',[left,right]):
        q={'id':f'D{i:02}{suffix}','text':text.replace('@',cue)}
        if '--requests' not in sys.argv:
            q.update(family=q['id'][:-1],fields=[(dict(t='text',n='num',b='check')[v[0]],v[1:]) for v in fields.split()],
                rows=inputs,output=kind,expected=[fn(inputs[:k]) for k in range(1,len(inputs)+1)])
        print(json.dumps(q,ensure_ascii=False))

x=[[6],[15],[10],[3],[11],[6],[28],[2]]
def values(f):
    return lambda rows:f([r[0] for r in rows])

emit(1,'직접 만든 빵을 이웃들한테 나눠 줬어. 한 집에 몇 개 줬는지 그때그때 쓸 테니 @ 알고 싶어.','n개수',x,
 ('지금까지 다 해서 몇 개인지','show',values(sum)),('집 한 곳당 평균 몇 개인지','show',values(mean)))
emit(2,'커피 주문부터 나올 때까지 몇 분인지 계속 재 볼 거야. 시간 적으면 @ 걸린 게 몇 분인지 띄워 줘.','n소요시간',x,
 ('제일 오래','show',values(max)),('제일 짧게','show',values(min)))
emit(3,'오늘 푼 퍼즐 수를 매일 한 번 기록할게. 하루에 10개@ 푼 날은 지금까지 며칠일까?','n퍼즐수',x,
 (' 이상','show',values(lambda a:sum(i>=10 for i in a))),('를 넘게','show',values(lambda a:sum(i>10 for i in a))))
emit(4,'도서관에서 빌린 권수를 갈 때마다 적을래. @ 평균 권수를 계속 보여 줘. 처음에는 있는 기록만 써.','n권수',x,
 ('최근 네 번의','show',values(lambda a:mean(a[-4:]))),('첫 방문부터 지금까지의','show',values(mean)))
k=[['소리',6],['하늘',9],['소리',5],['은하',4],['하늘',13],['소리',3],['하늘',1]]
def group(rows,fn):
    return [[key,fn([v for name,v in rows if name==key])] for key in dict(rows)]
emit(5,'지역마다 어떤지 보려고 마을 이름하고 주운 빈 병 개수를 매번 적어. 마을별로 @ 개수를 표로 보여 줘. 마을은 처음 입력한 순서로.','t마을 n개수',k,
 ('여태 모은 전체','table',lambda a:group(a,sum)),('한 번에 제일 많이 주운','table',lambda a:group(a,max)))
emit(6,'수강생 이름이랑 연습한 시간을 분 단위로 적을게. 같은 사람은 @ 전체 연습 시간 합계가 궁금해.','t수강생 n분',k,
 ('마지막에 쓴 시간만 남겨서','show',lambda a:sum(dict(a).values())),('예전 기록도 하나도 안 빼고','show',lambda a:sum(v for _,v in a)))
flags=[['라임',False],['레몬',True],['라임',True],['유자',False],['레몬',True],['라임',False],['망고',True]]
emit(7,'과일 이름이랑 유기농 여부를 넣으면 유기농@ 과일 이름만 순서대로 보고 싶어. 중복돼도 그대로 둬.','t과일 b유기농',flags,
 ('인','list',lambda a:[n for n,b in a if b]),('이 아닌','list',lambda a:[n for n,b in a if not b]))
emit(8,'행사에 참여한 닉네임과 인증 여부를 차례로 남길게. 인증한 닉네임을 @ 인증된 순서로 나열해 줘.','t닉네임 b인증',flags,
 ('중복도 그대로 두고','list',lambda a:[n for n,b in a if b]),('처음 한 번만 남기고','list',lambda a:list(dict.fromkeys(n for n,b in a if b))))
y=[[150,3],[120,8],[120,2],[800,4],[700,9],[100,6],[90,4]]
emit(9,'꽃 한 송이 가격이랑 송이 수를 주문마다 적어 놓고 가격에 수량을 곱한 금액을 볼 거야. @ 금액이 얼마야?','n가격 n수량',y,
 ('주문 전체 합산','show',lambda a:sum(p*q for p,q in a)),('가장 비싸게 들어온 주문 한 건의','show',lambda a:max(p*q for p,q in a)))
emit(10,'작업 하나 끝날 때마다 배정 시간과 실제 걸린 시간을 분으로 쓸게. 매번 @ 전부 더해 보여 줘. 음수도 그대로 포함해.','n배정 n실제',y,
 ('배정 시간에서 실제 시간을 뺀 값을','show',lambda a:sum(p-q for p,q in a)),('두 시간을 더한 값을','show',lambda a:sum(p+q for p,q in a)))
emit(11,'실내 놀이터에서 결제한 이용료를 한 건씩 기록하려고. 10원까지는 면제해 주는 행사라 @ 합계를 보여 줘.','n이용료',x,
 ('10원이 넘는 이용료만 골라 그 금액 전체의','show',values(lambda a:sum(v for v in a if v>10))),('각각 10원을 뺀 뒤 양수로 남은 부분만의','show',values(lambda a:sum(max(0,v-10) for v in a))))
emit(12,'미니 게임이 끝날 때마다 참가자 이름이랑 획득 점수를 쓸게. 한 사람당 최고 점수를 표로 볼래. @ 순서로 놓고 동점은 먼저 등록한 사람이 위에 오게 해 줘.','t참가자 n점수',k,
 ('처음 이름을 등록한','table',lambda a:group(a,max)),('최고 점수가 높은','table',lambda a:sorted(group(a,max),key=lambda r:-r[1])))
