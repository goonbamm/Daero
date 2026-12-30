"""Learn additive logits for nine independent app choices from Korean paraphrases."""
from pathlib import Path
import base64, hashlib, json, math, re, sys, time, unicodedata
from collections import Counter
import numpy as np
import torch
import torch.nn.functional as F

AXES=dict(mode="record step ratio pair draw quiz timer task log vote other",
          key="no yes",flag="no yes negative",write="append upsert",map="x add sub mul div",
          where="any ge gt le lt",reduce="sum mean high low count raw distinct",
          group="no yes",window="all last")
AXES={k:v.split() for k,v in AXES.items()}
sizes=list(map(len, AXES.values()))
width=sum(sizes)
def normalized(s):
    s=unicodedata.normalize('NFKC',s).lower()
    return re.sub('[^가-힣a-z#]','',re.sub(r'[0-9]+(?:[.,][0-9]+)*','#',s))

def grams(s):
    s='^'+normalized(s)+'$'
    return sorted({s[j:j+k] for k in range(1,4) for j in range(len(s)-k+1)})

def held(p):
    return ((p['group']=='yes' and p['flag']=='negative' and p['reduce']=='mean')
        or (p['map']=='mul' and p['reduce']=='high')
        or (p['write']=='upsert' and p['reduce']=='distinct'))

def load(file):
    rows=[json.loads(s) for s in Path(file).read_text().splitlines()]
    for r in rows:
        assert len(r['texts'])==len(set(r['texts']))==4
        for k,v in AXES.items(): assert r['plan'][k] in v
    return rows

def targets(rows):
    return torch.tensor([[opts.index(r['plan'][k]) for k,opts in AXES.items()] for r in rows])

def evaluate(pred,dev):
    y=targets(dev)
    matched=(pred==y[:,None,:])
    record=(y[:,0]==0)
    hit=matched[:,:,0] & (matched.all(-1) | ~record[:,None])
    reserved=torch.tensor([held(r['plan']) for r in dev])
    return dict(texts=hit.numel(),correct=int(hit.sum()),families=len(dev),
                all4=int(hit.all(-1).sum()),some=int(hit.any(-1).sum()),
                heldFamilies=int(reserved.sum()),heldAll4=int(hit[reserved].all(-1).sum()),
                byAxis={k:dict(correct=int(matched[record if j else slice(None),:,j].sum()),
                  n=4*(int(record.sum()) if j else len(dev))) for j,k in enumerate(AXES)})

def fit(train,dev,full,dest):
    torch.manual_seed(724)
    start=time.perf_counter()
    count=4 if full else 1
    rows=[t for r in train for t in (r['texts'] if full else [r['texts'][int(hashlib.sha256(r['id'].encode()).hexdigest(),16)%4]])]
    tokens=[grams(t) for t in rows]
    freq=Counter(g for gs in tokens for g in gs)
    # Never partition by utterance. The control sees only its own vocabulary.
    vocab=sorted([g for g,n in freq.items() if n>=2],key=lambda g:(-freq[g],g))[:1024]
    lookup={g:i+1 for i,g in enumerate(vocab)}
    def encode(samples):
        ids=[[lookup[g] for g in gs if g in lookup] for gs in samples]
        return torch.nn.utils.rnn.pad_sequence([torch.tensor(v,dtype=torch.long) for v in ids],
            batch_first=True,padding_value=0)
    train_x=encode(tokens).reshape(len(train),count,-1)
    dev_x=encode([grams(t) for r in dev for t in r['texts']])
    y=targets(train)
    head=torch.nn.EmbeddingBag(len(vocab)+1,width,padding_idx=0,mode='sum')
    with torch.no_grad():head.weight.zero_()
    bias=torch.nn.Parameter(torch.zeros(width))
    def logits(x):
        return head(x)/(x.ne(0).sum(1,keepdim=True).clamp(min=1).float().sqrt())+bias
    opt=torch.optim.AdamW([head.weight,bias],lr=.08,weight_decay=.02)
    sched=torch.optim.lr_scheduler.CosineAnnealingLR(opt,14,eta_min=.025)
    for epoch in range(14):
        for b in torch.randperm(len(train)).split(64):
            opt.zero_grad(set_to_none=True)
            x=train_x[b].flatten(0,1)
            x=x.masked_fill(torch.rand(x.shape)<0.4,0)
            out=logits(x).view(len(b),count,width)
            loss=0
            for j,z in enumerate(out.split(sizes,-1)):
                p=y[b,j]
                ce=F.cross_entropy(z.flatten(0,1),p.repeat_interleave(count),reduction='none').view(len(b),count)
                if full:
                    # Bring different phrasings toward their common distribution.
                    mean=z.detach().softmax(-1).mean(1,keepdim=True)
                    ce=ce+.20*F.kl_div(z.log_softmax(-1),mean.expand_as(z),reduction='none').sum(-1)
                loss+=ce.mean() if not j else ce[y[b,0]==0].sum()/max(1,int((y[b,0]==0).sum())*count)
            loss.backward()
            opt.step()
        sched.step()
    run='family' if full else 'single'
    with torch.no_grad():
        raw=head.weight[1:].numpy()
        scales=np.maximum(np.abs(raw).max(0),1e-6)/127
        q=np.round(raw/scales).clip(-127,127).astype('int8')
        head.weight[1:].copy_(torch.from_numpy(q*scales))
        out=logits(dev_x)
        pred=torch.stack([z.argmax(-1) for z in out.split(sizes,-1)],-1).view(len(dev),4,-1)
        metrics=evaluate(pred,dev)
        model=dict(axes=AXES,vocab=vocab,scales=scales.tolist(),bias=bias.tolist(),
                   data=base64.b64encode(q.tobytes()).decode())
        payload=(json.dumps(model,ensure_ascii=False,separators=(',',':'))+'\n').encode()
        (dest/(run+'.json')).write_bytes(payload)
        with (dest/(run+'-dev.jsonl')).open('w') as f:
            for r,p in zip(dev,pred):
                for t,yhat in zip(r['texts'],p.tolist()):
                    print(json.dumps(dict(text=t,labels=yhat),ensure_ascii=False),file=f)
    return dict(train=len(rows),families=len(train),epochs=14,steps=14*math.ceil(len(train)/64),
                parameters=raw.size+width,features=len(vocab),width=width,bytes=len(payload),
                sha256=hashlib.sha256(payload).hexdigest(),seconds=round(time.perf_counter()-start,3),
                dev=metrics)

if __name__=='__main__':
    torch.set_num_threads(2)
    tr,ds,out=sys.argv[1:]
    train,dev=load(tr),load(ds)
    assert not any(held(r['plan']) for r in train)
    assert not set(t for r in train for t in r['texts']).intersection(t for r in dev for t in r['texts'])
    dest=Path(out)
    dest.mkdir()
    report=dict(seed=724,torch=torch.__version__,trainHash=hashlib.sha256(Path(tr).read_bytes()).hexdigest(),
        devHash=hashlib.sha256(Path(ds).read_bytes()).hexdigest())
    for run in ('single','family'):
        report[run]=fit(train,dev,run=='family',dest)
        print(run,report[run],flush=True)
    (dest/'training.json').write_text(json.dumps(report,indent=2)+'\n')
