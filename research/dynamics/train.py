"""Ragged event-to-graph transduction. One attention query per mention."""
from pathlib import Path
import sys,json,random,time,hashlib
import torch
from torch import nn
import torch.nn.functional as F

groups=['재고 잔액 수량판 인원 누적 보유','입고 입금 충전 적립 입장 증가 추가 획득','출고 출금 차감 사용 퇴장 감소 소비 지출','남은 잔여 빈자리 여유','비우기 초기화 리셋','정원 최대 한도 상한','부족 음수 초과금지 잔고보호','수량 금액 직접 숫자','교환 쿠폰 보상 무료','도달 달성 경고 완료','기록 표시 함께 관리','보조 별도 누계 두번째','판매 반납 집계 보조추가','옮기기 이체 이동 전환']
groups=[g.split() for g in groups]
vocab=['_']+sum(groups,[])
heads=['skip state input inc dec reset room reached transfer'.split(),
       'none main aux both'.split(),'none one field cost'.split(),'none floor cap'.split()]

def example(r):
    aux=r.random()<.55
    cap=r.random()<.55
    protect=r.random()<.55
    amount=r.random()<.5
    tags=[0,1,2]
    if aux:tags.extend([11,r.choice([12,13])])
    if amount:tags.append(7)
    if cap:
        tags.append(5)
        if r.random()<.7:tags.append(3)
    if protect:tags.append(6)
    if r.random()<.48:tags.append(4)
    if r.random()<.42:tags.append(8)
    if r.random()<.45:tags.append(9)
    if r.random()<.6:tags.append(10)
    tags.extend(r.choices([1,2,10],k=r.randrange(4)))
    r.shuffle(tags)
    amt=2 if amount else 1
    rules={0:[1,1,0,0],11:[1,2,0,0],1:[3,1,amt,2 if cap else 0],
      2:[4,1,amt,int(protect)],3:[6,1,0,0],4:[5,3 if aux else 1,0,0],
      7:[2,0,0,0],8:[4,1,3,1],9:[7,1,0,0],12:[3,2,amt,0],13:[8,3,amt,1]}
    return tuple(vocab.index(r.choice(groups[t])) for t in tags),[rules.get(t,[0]*4) for t in tags],(8 in tags and 13 in tags) or (3 in tags and 9 in tags and 4 in tags)

def corpus(n,held):
    r=random.Random(579+held);data={}
    while len(data)<n:
        x,y,h=example(r)
        if h==held:data[x]=y
    return torch.tensor([list(k)+[0]*(17-len(k)) for k in data]),torch.tensor([v+[[-100]*4]*(17-len(v)) for v in data.values()])

class Model(nn.Module):
    def __init__(self):
        super().__init__()
        self.emb=nn.Embedding(len(vocab),24)
        self.qkv=nn.Linear(24,72)
        self.mix=nn.Linear(24,24)
        self.norm=nn.LayerNorm(24)
        self.up=nn.Linear(24,48)
        self.down=nn.Linear(48,24)
        self.final=nn.LayerNorm(24)
        self.out=nn.Linear(24,sum(map(len,heads)))
    def forward(self,x):
        b,n=x.shape
        e=self.emb(x)
        q,k,v=self.qkv(e).reshape(b,n,3,3,8).permute(2,0,3,1,4)
        score=(q@k.transpose(-2,-1))/8**.5
        m=score.masked_fill(x[:,None,None,:]==0,-1e4).softmax(-1)@v
        h=self.norm(e+self.mix(m.transpose(1,2).reshape(b,n,24)))
        return self.out(self.final(h+self.down(self.up(h).relu()))).split(list(map(len,heads)),-1)

if __name__=='__main__':
    path=Path(sys.argv[1]);path.mkdir()
    torch.set_num_threads(2);torch.manual_seed(579);torch.use_deterministic_algorithms(True)
    x,y=corpus(50000,False);a,b=corpus(2048,True)
    m=Model();opt=torch.optim.AdamW(m.parameters(),lr=.005)
    log=[];start=time.monotonic()
    for epoch in range(6):
        for idx in torch.randperm(len(x)).split(256):
            opt.zero_grad()
            loss=sum(F.cross_entropy(o.flatten(0,1),y[idx,:,j].flatten()) for j,o in enumerate(m(x[idx])))
            loss.backward();opt.step()
        with torch.no_grad():
            p=m(a)
            exact=((torch.stack([o.argmax(-1) for o in p],-1)==b)|(b==-100)).all(-1).all(-1).sum().item()
            log.append(exact);print(epoch+1,exact,flush=True)
    def save(file,data):
        buf=json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
        (path/file).write_bytes(buf)
        return hashlib.sha256(buf).hexdigest()
    sha=save('model.json',dict(vocab=vocab,heads=heads,w={k:v.tolist() for k,v in m.state_dict().items()}))
    save('training.json',dict(sha=sha,parameters=sum(t.numel() for t in m.parameters()),seconds=time.monotonic()-start,train=len(x),held=len(a),hits=log))
    save('parity.json',dict(x=a[:16].tolist(),y=torch.cat(p,2)[:16].tolist()))
