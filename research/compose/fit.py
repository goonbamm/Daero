"""CPU-only character role tagging. The JS runtime uses the exact same weights."""
import base64, json, random, sys, hashlib, time

from pathlib import Path
import torch
from torch import nn
import torch.nn.functional as F

reserved = [set(s.split()) for s in ('GROUP HIGH','GROUP NEG MEAN','MUL LOW','DISTINCT UPSERT')]
def held(row):
    labels = {s[0] for s in row['spans']}
    return [i for i,combo in enumerate(reserved) if combo <= labels]

def read(p):
    return [json.loads(s) for s in Path(p).read_text().splitlines()]

def token(c):
    return '0' if '0' <= c <= '9' else c

def label_row(row):
    y = ['_'] * len(row['text'])
    for tag, start, stop in row['spans']:
        assert 0 <= start < stop <= len(y), row
        assert all(k == '_' for k in y[start:stop]), row
        y[start:stop] = [tag] * (stop-start)
    return y

def spans(y):
    ans=[]
    for i,k in enumerate(y):
        if not k: continue
        if ans and ans[-1][0]==k and ans[-1][2]==i:
            ans[-1][2]+=1
        else:
            ans.append([k,i,i+1])
    return {tuple(x) for x in ans}

width = 32
dilations = [1,2,4,8,1]
class Network(nn.Module):
    def __init__(self,n,k):
        super().__init__()
        self.embed = nn.Embedding(n,width,padding_idx=0)
        self.convs = nn.ModuleList(nn.Conv1d(width,width,3,padding=d,dilation=d) for d in dilations)
        self.readout = nn.Linear(width,k)

    def forward(self,x):
        mask = (x!=0).unsqueeze(-1)
        if self.training:
            # Occasionally hide whole characters to learn from nearby particles.
            x = torch.where(mask.squeeze(-1) & (torch.rand(x.shape)<.055),1,x)
        h = self.embed(x)
        for conv in self.convs:
            v = conv(h.transpose(1,2)).transpose(1,2)
            h = (h + F.relu(F.layer_norm(v,(width,)))) * mask
        return self.readout(h)

def run():
    corpus,devfile,out=sys.argv[1:4]
    pilot='--pilot' in sys.argv[4:]
    out=Path(out)
    out.mkdir(exist_ok=False)
    torch.manual_seed(217)
    torch.set_num_threads(2)
    random.seed(217)
    allrows=read(corpus)
    train=[r for r in allrows if not held(r)]
    dev=read(devfile)
    assert not {r['text'] for r in train}.intersection(r['text'] for r in dev)
    assert len({r['text'] for r in train})==len(train)
    tags=['_']+sorted({k for r in train for k,_,_ in r['spans']})
    vocab=sorted({token(c) for r in train for c in r['text']})
    index = {c:i+2 for i,c in enumerate(vocab)}
    ids = {k:i for i,k in enumerate(tags)}
    def encode(rows):
        length = max(len(r['text']) for r in rows)
        def pad(x,v): return x+[v]*(length-len(x))
        return (torch.tensor([pad([index.get(token(c),1) for c in r['text']],0) for r in rows]),
                torch.tensor([pad([ids[k] for k in label_row(r)],-100) for r in rows]))
    x,y=encode(train)
    dx,dy=encode(dev)
    freq=torch.bincount(y[y>=0],minlength=len(tags)).float()
    weights=(freq.max()/freq.clamp(min=1)).pow(.24).clamp(max=5.)
    # Separate noun identity from grammatical context. Marking a whole
    # noun as unknown simulates names/units not in the synthetic vocabulary.
    noun = torch.zeros_like(y,dtype=torch.bool)
    for k in ('KEY','NUM','FLAG','TEXT'):
        noun |= (y==ids[k])
    model=Network(len(vocab)+2,len(tags))
    optimizer=torch.optim.AdamW(model.parameters(),lr=.006,weight_decay=.005)
    scheduler=torch.optim.lr_scheduler.CosineAnnealingLR(optimizer,18,eta_min=.0007)
    print('train',len(train),'dev',len(dev),'length',x.shape[1],'params',sum(p.numel() for p in model.parameters()),tags,flush=True)
    def evaluate(pred):
        result=[]
        for i,row in enumerate(dev):
            n=len(row['text'])
            gold=spans(dy[i,:n].tolist())
            proposed=spans(pred[i,:n].tolist())
            result.append([len(gold),len(proposed),len(gold&proposed),int(gold==proposed)])
        def score(idx):
            a,b,c,e=[sum(result[i][j] for i in idx) for j in range(4)]
            return dict(rows=len(idx),gold=a,predicted=b,matched=c,f1=round(2*c/max(1,a+b),6),exact=e)
        return dict(chars=int((dy>=0).sum()),correct=int((pred==dy).sum()),
                    all=score(range(len(dev))),held=score([i for i,r in enumerate(dev) if held(r)]),
                    combos=[score([i for i,r in enumerate(dev) if j in held(r)]) for j in range(len(reserved))])
    def export():
        buf=bytearray()
        def push(v): buf.extend(v.detach().contiguous().numpy().astype('<f4').tobytes())
        push(model.embed.weight)
        for conv in model.convs:
            push(conv.weight.permute(2,0,1))
            push(conv.bias)
        push(model.readout.weight)
        push(model.readout.bias)
        meta=dict(vocab=''.join(vocab),tags=tags,width=width,dilations=dilations,params=len(buf)//4,
                  sha256=hashlib.sha256(buf).hexdigest())
        meta['payload']=base64.b64encode(buf).decode()
        (out/'network.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n')
    if not pilot:
        weights=weights.pow(.5)
    best=-1
    history=[]
    started=time.perf_counter()
    for epoch in range(1,19):
        model.train()
        for b in torch.randperm(len(train)).split(128):
            optimizer.zero_grad(set_to_none=True)
            limit=int((x[b]!=0).sum(1).max())
            inputs=x[b,:limit].clone()
            if not pilot:
                hidden=(torch.rand(len(b),1)<.36) & noun[b,:limit]
                inputs[hidden]=1
                # Insert noise at arbitrary locations without changing labels.
                outside=(y[b,:limit]==0)&(torch.rand(inputs.shape)<.13)
                inputs[outside]=torch.randint(1,len(vocab)+2,inputs.shape)[outside]
            logits=model(inputs)
            loss=F.cross_entropy(logits.flatten(0,1),y[b,:limit].flatten(),weight=weights)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(),2.)
            optimizer.step()
        scheduler.step()
        with torch.no_grad():
            model.eval()
            pred=model(dx).argmax(-1)
            metrics=evaluate(pred)
            history.append(metrics)
            print(epoch,metrics['all'],metrics['held'],round(time.perf_counter()-started,2),flush=True)
            if metrics['all']['f1']>best:
                best=metrics['all']['f1']
                chosen=epoch
                export()
                with (out/'predictions.jsonl').open('w') as f:
                    for row,yp in zip(dev,pred):
                        f.write(json.dumps(dict(text=row['text'],expected=row['spans'],tags=yp[:len(row['text'])].tolist()),ensure_ascii=False)+'\n')
    report=dict(pilot=pilot,seed=217,torch=torch.__version__,seconds=round(time.perf_counter()-started,3),train=len(train),
                raw=len(allrows),dev=len(dev),choice=chosen,excluded=[dict(tags=sorted(combo),dropped=sum(j in held(r) for r in allrows)) for j,combo in enumerate(reserved)],
                hashes=[hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in (corpus,devfile)],
                history=history)
    (out/'training.json').write_text(json.dumps(report,indent=2)+'\n')

if __name__=='__main__':
    run()
