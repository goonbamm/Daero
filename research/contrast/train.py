"""Three small CPU classifiers. No prompts, previous weights or runtime imports."""
from collections import Counter
from pathlib import Path
import re, json, hashlib, time, base64, sys, unicodedata
import numpy as np
import torch
from torch.nn import functional as F
from data import pairs
from review_data import examples

axes={k:s.split() for k,s in dict(
 mode="record step score vote draw queue task timer quiz pair ratio other",
 key="no yes",group="no yes",write="append upsert",window="all last",map="x add sub mul div",
 reduce="sum mean high low count raw distinct",where="any ge gt le lt",flag="no yes negative").items()}
width=sum(map(len,axes.values()))
def clean(t):
    return re.sub('[^가-힣a-z#]','',re.sub(r'[0-9]+(?:[.,][0-9]+)*','#',unicodedata.normalize('NFKC',t).lower()))

def features(text,judge):
    if judge:
        words=['_'+w+'_' for w in re.findall('[가-힣a-z#]+',re.sub('[0-9]+','#',text.lower()))]
        return sorted({w[i:i+n] for w in words for n in (2,3,4) for i in range(len(w)-n+1)})
    s='^'+clean(text)+'$'
    return sorted({s[j:j+k] for k in range(1,4) for j in range(len(s)-k+1)})

def build(out):
    train=list(pairs())
    review=list(examples())
    one=[item for pair in train for item in pair]
    assert not set(clean(t) for t,_ in one)&set(clean(t) for t,_ in review)
    for name,rows in [('pairs',train),('review',review)]:
        with (out/(name+'.jsonl')).open('w') as f:
            for row in rows:print(json.dumps(row,ensure_ascii=False),file=f)
    return one,review

def fit(rows,kind,out):
    judge=kind=='review'
    rng=552 if judge else 150
    torch.manual_seed(rng)
    start=time.monotonic()
    gs=[features(t,judge) for t,_ in rows]
    freq=Counter(g for items in gs for g in items)
    vocab=sorted(freq,key=lambda k:(-freq[k],k))[:3072 if judge else 2048]
    idx={t:i+1 for i,t in enumerate(vocab)}
    features_x=torch.nn.utils.rnn.pad_sequence([torch.tensor([idx[g] for g in items if g in idx],dtype=torch.long) for items in gs],batch_first=True)
    y=torch.tensor([[opts.index(d.get(k,opts[0])) for k,opts in axes.items()] for _,d in rows])
    table=torch.nn.EmbeddingBag(len(vocab)+1,width,padding_idx=0,mode='sum')
    with torch.no_grad():table.weight.zero_()
    b=torch.nn.Parameter(torch.zeros(width))
    opt=torch.optim.AdamW([table.weight,b],lr=.09,weight_decay=.015)
    offsets=torch.tensor(np.cumsum([0]+list(map(len,axes.values()))[:-1]))
    actual=y+offsets
    heads=torch.arange(len(axes)).repeat_interleave(torch.tensor(list(map(len,axes.values()))))
    valid=(y[:,:1]==0)|(torch.arange(len(axes))==0)
    mult=1 if judge else 2
    def forward(x):
        return table(x)/(x.ne(0).sum(1,keepdim=True).float().clamp_min(1).sqrt())+b
    for ep in range(9):
        for batch in torch.randperm(len(rows)//mult).split(192//mult):
            ids=(batch[:,None]*mult+torch.arange(mult)).flatten()
            x=features_x[ids]
            x=x.masked_fill(torch.rand(x.shape)<(.16 if judge else .27),0)
            z=forward(x)
            mask=valid[ids]
            if judge:
                truth=torch.zeros_like(z).scatter_(1,actual[ids],1.)
                cost=F.binary_cross_entropy_with_logits(z,truth,reduction='none',pos_weight=torch.tensor(2.))
                loss=(cost*mask[:,heads]).sum()/len(ids)
            else:
                c=torch.stack([F.cross_entropy(v,y[ids,j],reduction='none') for j,v in enumerate(z.split(list(map(len,axes.values())),-1))],1)
                loss=(c*mask).sum()/len(ids)
                if kind=='paired':
                    # The other member supplies a hard negative only on changed axes.
                    pos=actual[ids]
                    neg=pos.view(-1,2,len(axes)).flip(1).flatten(0,1)
                    margin=z.gather(1,pos)-z.gather(1,neg)
                    loss+=.7*(F.softplus(2-margin)*mask*(pos!=neg)).sum()/len(ids)
            opt.zero_grad()
            loss.backward()
            opt.step()
    with torch.no_grad():
        w=table.weight[1:].numpy()
        scale=np.maximum(np.abs(w).max(0),1e-5)/127
        q=(w/scale).round().clip(-127,127).astype('int8')
        table.weight[1:].copy_(torch.from_numpy(q*scale))
        model=dict(axes=axes,vocab=vocab,scales=scale.tolist(),bias=b.tolist(),data=base64.b64encode(q.tobytes()).decode())
        raw=(json.dumps(model,ensure_ascii=False,separators=(',',':'))+'\n').encode()
        (out/(kind+'.json')).write_bytes(raw)
        sample=rows[::97]
        predictions=[a.argmax(-1).tolist() for a in forward(features_x[::97]).split(list(map(len,axes.values())),-1)]
        parity=[(s,list(pred)) for (s,_),pred in zip(sample,zip(*predictions))]
    return dict(seed=rng,n=len(rows),epochs=9,features=len(vocab),parameters=w.size+width,seconds=round(time.monotonic()-start,2),bytes=len(raw),sha256=hashlib.sha256(raw).hexdigest()),parity

if __name__=='__main__':
    torch.set_num_threads(2)
    out=Path(sys.argv[1])
    out.mkdir()
    x,v=build(out)
    metrics={'torch':torch.__version__,'numpy':np.__version__}
    parity={}
    for name in ['review','plain','paired']:
        metrics[name],parity[name]=fit(v if name=='review' else x,name,out)
        print(name,metrics[name],flush=True)
    (out/'training.json').write_text(json.dumps(metrics,indent=2)+'\n')
    (out/'parity.json').write_text(json.dumps(parity,ensure_ascii=False)+'\n')
