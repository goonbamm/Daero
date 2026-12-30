"""Word-aligned targets. Labels are attached by the generator, never inferred from test text."""
import random,re
ops='skip num field init state start add sub mul div pct avg max min ge gt le lt inc dec reset gap rate'.split()
# inc/dec optionally point at an explicit amount in the second slot
groups=[
'더하 더해 더한 더해서 합 합계 합산 더하고 합치 합쳐 합친 합한 총합 총액 플러스',
'빼 빼고 뺀 빼줘 차액 차이 차감 제외한 제하고 빼서 마이너스',
'곱 곱해 곱한 곱해서 곱하고 곱하 곱하기 곱해줘',
'나누 나눈 나눠 나누고 나눠줘 나눠서 나누기 균등분배',
'평균 평균값 중간값','최대 큰 큰값 최댓값 높은 많은','최소 작은 작은값 최솟값 낮은 적은',
'퍼센트 % 프로','이상이면 이상 넘거나 도달하면 이상일 ≥','초과하면 초과 넘으면 넘을 넘길 넘는 보다크면 넘기면 >',
'이하이면 이하면 이하 이하일 ≤','미만이면 미만 모자라면 작으면 적으면 밑이면 미만일 <',
'추가 올리기 올려 올리고 증가 늘려 늘리고 충전 적립 입장 입금 입고 득점 받기 더하기 올리는 올려줘 들어오면 늘리는 플러스버튼',
'감소 줄여 내리기 낮추기 내리고 내리는 퇴장 감소 차감하기 사용 출금 출고 줄이고 줄이는 빼기 내려줘 나가면 줄여줘',
'초기화 초기화하고 리셋 비우기 원래대로 처음으로 되돌리기 모두지우기',
'남은 나머지 잔여 남는 여유 부족분 남았는지 남을',
'비율 달성률 퍼센트로 진행률 사용률 점유율',
'처음 시작 기본 초깃값 초기값 기본값 처음엔 현재 각각 초기 시작값',
'입력 입력하고 넣고 입력하면 입력해서 적고 정하면 주면 쓰고 입력받아 입력받고 받아 적으면 바꾸고 입력할 입력값 넣으면',
'한번 누르면 버튼 누를 눌러 클릭 한번에 번마다 버튼으로 하나씩 씩 때마다 때 버튼도 눌러서',
'알려줘 알려 경고 표시 표시해 보여줘 보여 줘 해줘 띄워 경고해 알려주고 표시하고 알려주면 보여주고 계산 계산해 보고 싶어 싶다 만들고 관리 만들래 만들어 만들어줘 필요해 확인 바로 같이 따로 앱 관리하고 싶고 되는 해 줘요 얼마인지 결과 값 각각 다시 그 둘 두 두개의 둘의 두개 모두 총 얼마나 수 있게 할 수치 때는 이면 되면 경우 그리고 만약 되게 하는 한 버튼을 이거 이를 이번 여기서 동시에 끝에',
'개 원 명 리터 장 kg g 점 회 분 시간 개씩 명씩 점씩 원씩 개로 원으로 명으로 부터 로 으로 에서',
'재고 잔액 점수 인원 카운터 수량 횟수 보유량',
'단가 가격 수량 개수 가로 세로 길이 무게 예산 목표 금액 비용 인원 인원수 거리 시간 속도 높이 할인율 세금 배송비 한도 정원 기준',
]
lex={v:i+3 for i,g in enumerate(groups) for v in g.split()}
particles='으로부터 에서는 에서 에게 이랑 하고 까지 부터 으로 마다 보다 만큼 라는 은 는 이 가 에 의 을 를 과 와 도 랑 로 만 씩'.split()
def words(text):
    out=[]
    for m in re.finditer(r'\d+(?:\.\d+)?|[가-힣a-zA-Z_]+|[.,!?%<>≤≥]',text):
        w=m[0]; tail=0
        if w[0].isdigit(): kind=1
        elif w in '.,!?': kind=2
        else:
            if w not in lex:
                for j,p in enumerate(particles):
                    if w.endswith(p) and len(w)>len(p):
                        w=w[:-len(p)];tail=j+1;break
            kind=lex.get(w,0)
        out.append((w,kind,tail,m.start()))
    return out[:96]
def sample(r):
    chunks=[]; labels={}
    names=r.sample('단가 가격 수량 개수 가로 세로 길이 무게 예산 목표 금액 비용 인원 인원수 거리 시간 속도 높이 할인율 세금 배송비 한도 정원 기준 재고 잔액 점수 사과 파랑 빨강 바나나 민수 다람쥐 커피 노을 소나무 조개 타일 방울 기차 꽃잎 모래 우유 학생 동전 쿠폰 떡볶이 자재 병아리'.split(),18)
    pick=r.choice
    def emit(s,op='skip',*args):
        if not s:return
        i=len(chunks);chunks.append(s)
        if op!='skip':labels[i]=(ops.index(op),*args)
        return i
    def noise():
        emit(pick(['','이번 행사에서','내가 정한','오늘 작업할 때','동아리에서 쓸 건데','친구들과 같이','가게에서','우리 반에서','간단하게','집에서','실시간으로','바로','따로','한 화면에서','매번','']))
    def num():return emit(str(r.randint(1,999)),'num')
    def field(suf='',state=False):
        n=names.pop()
        if r.random()<.32:
            i=emit(n+pick(['은','는','을','를','']))
            emit(pick(['처음','초기값','기본','시작값','','']))
            j=num();emit(pick(['으로','로','부터','원','개','','점']))
            labels[i]=(ops.index('start' if state else 'init'),j)
            return i
        return emit(n+suf,'state' if state else 'field')
    def condition(a):
        emit(pick(['그 값이','결과가','이게','값이','','']))
        b=num() if r.random()<.85 else field()
        emit(pick(['원','개','점','명','','']))
        j=r.randrange(4)
        emit(pick(groups[8+j].split()),['ge','gt','le','lt'][j],a,b)
        emit(pick(['경고해 줘','알려줘','바로 표시','알려주고','경고 표시해 줘']))
    noise()
    for k in range(1+(r.random()<.35)):
        if k:emit(pick(['. 그리고',',','그리고','따로','다음은']));noise()
        if r.random()<.38:
            a=field(pick(['을','는','를','','은']),True)
            emit(pick(['','카운터','관리하고','시작해서','버튼으로','기록할 때','버튼 누르면']))
            for j in pick([[0,1],[0,1,2],[0],[1,0],[0,2],[1],[0,1]]):
                args=[a]
                if j!=2 and r.random()<.6:
                    args.append(num());emit(pick(['씩','개씩','점씩','원씩','명씩','']))
                emit(pick(groups[12+j].split()),['inc','dec','reset'][j],*args)
                emit(pick(['','버튼','버튼도','할 수 있게','하고',',','']))
            if r.random()<.55:condition(a)
        else:
            a=field(pick(['와','과','이랑','에','에서','을','를','랑','','하고']))
            for j in range(1+(r.random()<.55)+(r.random()<.15)):
                if j:emit(pick(['그 값에서','여기에','결과를','그 다음','다시','거기에','한 뒤','그리고','']))
                op=pick([0,1,2,3,4,5,6,7,15,16,0,1,2,3])
                b=num() if r.random()<.33 or op==7 else field(pick(['을','를','로','으로','도','','','']))
                emit(pick(['','','입력하면','넣고','입력받아','두 값의','중','']))
                a=emit(pick(groups[op].split()),{0:'add',1:'sub',2:'mul',3:'div',4:'avg',5:'max',6:'min',7:'pct',15:'gap',16:'rate'}[op],a,b)
            emit(pick(['알려줘','보여주고','계산해 줘','보고 싶어','값을 보여줘','']))
            if r.random()<.66:condition(a)
    emit(pick(['','앱 만들어줘','보고 싶어','해 줘','계산해 줘','한번에 보고 싶어','.']))
    text=' '.join(chunks)
    starts={};pos=0
    for i,chunk in enumerate(chunks):starts[pos]=i;pos+=len(chunk)+1
    w=words(text);idx={starts[p]:j for j,(_,_,_,p) in enumerate(w) if p in starts}
    targets=[(0,-1,-1)]*len(w)
    for i,(op,*args) in labels.items():
        if i not in idx or any(j not in idx for j in args):return sample(r)
        targets[idx[i]]=(op,*[idx[j] for j in args],*([-1]*(2-len(args))))
    return text,w,targets
