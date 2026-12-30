"""One parallel Transformer decoder block over Korean keyword embeddings."""
import sys,json,random,time,hashlib
from pathlib import Path
import torch
from torch import nn
from torch.nn.functional import cross_entropy

words=[
 '성공 명중 찬성 승리 득점 합격 정답 앞면 넣은 이긴',
 '실패 빗나 반대 패배 실점 불합격 오답 뒷면 놓친 진횟수',
 '성공률 성공율 명중률 찬성률 득점률 정답률 승률 비율 퍼센트 확률',
 '합계 합산 총합 총시도 전체횟수 총횟수 총투표 전체수 시도수',
 '격차 차이 몇점차 앞서',
 '입금 입고 적립 더하기 수입 증가 들어오 보충 충전 플러스 늘리 더해',
 '출금 출고 사용액 지출 감소 나가 차감 빼기 마이너스 줄이 빼줘',
 '금액 수량 액수 숫자 만큼 입력한 직접입력 적은수',
 '버튼 클릭 한번씩 하나씩 하나만 탭 누르 눌러 누를',
 '초기화 리셋 처음부터 전부지 새로시작 영으로 0으로 모두지',
 '대기열 대기자 줄서 순번 대기명단 웨이팅 줄을 대기순서',
 '호출 맨앞 먼저온 다음사람 첫번째 순서대로 차례대로 맨위',
 '삭제 지우 제거 취소 빼고 지울 지워',
 '명단 목록 리스트 항목 이름 메뉴 후보 할일',
 '추첨 무작위 랜덤 뽑기 뽑아 뽑고 뽑을 골라',
 '중복 같은이름 한번만 겹치 동일한',
 '마지막 최근 맨끝 뒤에서 직전',
 '잔액 재고 잔고 남은 남아 보유',
 '보여 기록 화면 관리 보고 확인 하려 표시 함께 바로'
]
words=[x.split() for x in words]
vocab=['_']+sum(words,[])
assert len(set(vocab))==len(vocab)
types='none num text scalar list add sub push remove shift draw clear sum rate gap count first pop unique'.split()
refs=['none','input','one','a','b','both']
slots=['input','a','b','primary','second','take','delete','reset','total','ratio','diff','front']
def sample(r,held):
    graph={}
    cues=set()
    def emit(slot,op,target='none',src='none'):
        graph[slot]=[types.index(op),refs.index(target),refs.index(src)]
    def coin(n):return r.random()<n
    mode=r.randrange(3)
    if mode==0:
        cues.update([0,1])
        emit('a','scalar');emit('b','scalar')
        emit('primary','add','a','one');emit('second','add','b','one')
        for c,slot,op in [(2,'ratio','rate'),(3,'total','sum'),(4,'diff','gap')]:
            if coin(.55):cues.add(c);emit(slot,op,'both')
    elif mode==1:
        cues.add(5)
        emit('a','scalar')
        if coin(.65):cues.add(17)
        src='one'
        if coin(.6):cues.add(7);emit('input','num');src='input'
        emit('primary','add','a',src)
        if coin(.82):cues.add(6);emit('second','sub','a',src)
    else:
        queue=coin(.5)
        cues.add(10 if queue else 13)
        if coin(.35):cues.add(13)
        emit('input','text');emit('a','list')
        if coin(.42):cues.add(15)
        emit('primary','unique' if 15 in cues else 'push','a','input')
        emit('total','count','a')
        if queue:
            cues.add(11);emit('take','shift','a');emit('front','first','a')
        elif coin(.7):
            cues.add(14);emit('take','draw','a')
        if coin(.6):cues.add(12);emit('delete','remove','a')
    if coin(.55):cues.add(8)
    if coin(.45):
        cues.add(9)
        emit('reset','clear','both' if mode==0 else 'a')
    if mode==1 and coin(.4):cues.add(16);emit('delete','pop','a')
    # Withhold reset + difference, reset + pop, and unique + delete + draw.
    novel=({9,4}<=cues or {9,16}<=cues or {15,12,14}<=cues)
    if novel!=held:return None
    tokens=[r.choice(words[i]) for i in sorted(cues)]+r.sample(words[18],r.randrange(3))
    r.shuffle(tokens)
    return tokens,[graph.get(k,[0,0,0]) for k in slots]

def corpus(n,held):
    r=random.Random(491+held)
    data={}
    while len(data)<n:
        row=sample(r,held)
        if row:data[tuple(row[0])]=row[1]
    return torch.tensor([[vocab.index(t) for t in ts]+[0]*(14-len(ts)) for ts in data]),torch.tensor(list(data.values()))

class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.emb=nn.Embedding(len(vocab),24)
        self.queries=nn.Parameter(torch.randn(len(slots),24))
        self.kv=nn.Linear(24,48)
        self.mix=nn.Linear(24,24)
        self.norm=nn.LayerNorm(24)
        self.up=nn.Linear(24,48)
        self.down=nn.Linear(48,24)
        self.final=nn.LayerNorm(24)
        self.out=nn.Linear(24,len(types)+2*len(refs))
    def forward(self,x):
        b,t=x.shape
        k,v=self.kv(self.emb(x)).reshape(b,t,2,3,8).permute(2,0,3,1,4)
        q=self.queries.reshape(-1,3,8).transpose(0,1)
        s=(q@k.transpose(-2,-1))/8**.5
        y=s.masked_fill(x[:,None,None,:]==0,-1e4).softmax(-1)@v
        z=self.norm(self.queries+self.mix(y.transpose(1,2).reshape(b,-1,24)))
        return self.out(self.final(z+self.down(self.up(z).relu()))).split([len(types),len(refs),len(refs)],-1)

if __name__=='__main__':
    out=Path(sys.argv[1]);out.mkdir()
    torch.manual_seed(491);torch.set_num_threads(2);torch.use_deterministic_algorithms(True)
    net=Net();opt=torch.optim.AdamW(net.parameters(),lr=.005)
    x,y=corpus(12288,False);a,b=corpus(1024,True)
    start=time.monotonic()
    for epoch in range(14):
        for i in torch.randperm(len(x)).split(128):
            loss=sum(cross_entropy(p.flatten(0,1),y[i,:,j].flatten()) for j,p in enumerate(net(x[i])))
            opt.zero_grad();loss.backward();opt.step()
        with torch.no_grad():
            pred=net(a)
            hit=torch.stack([p.argmax(-1) for p in pred],-1)==b
            print(epoch+1,float(loss.detach()),hit.all(2).all(1).sum().item(),flush=True)
    def save(file,data):
        buf=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
        (out/file).write_bytes(buf)
        return hashlib.sha256(buf).hexdigest()
    sha=save('model.json',dict(words=words,vocab=vocab,types=types,refs=refs,slots=slots,w={k:v.tolist() for k,v in net.state_dict().items()}))
    save('training.json',dict(model=sha,params=sum(t.numel() for t in net.parameters()),seconds=time.monotonic()-start,train=len(x),held=len(a),exact=int(hit.all(2).all(1).sum()),torch=torch.__version__))
    save('parity.json',dict(x=a[:24].tolist(),y=torch.cat(pred,2)[:24].tolist()))
