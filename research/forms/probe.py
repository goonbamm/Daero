"""Development diagnostic only: predict an unordered operator inventory, no program generation."""
import json, re, numpy as np
from pathlib import Path
rows=[json.loads(line) for line in Path('pilot.jsonl').read_text().splitlines()]
def features(text):
    s='^'+re.sub(r'\d+(?:\.\d+)?','#',text.lower())+'$'
    return {s[i:i+k] for k in (2,3,4) for i in range(len(s)-k+1)}
def labels(nodes):
    tags=set()
    for op,_,*args in nodes:
        if op not in ('lit','ref','it','i','param','app','show','let','fn') and not op.startswith('#'):
            tags.add(op)
        tags.update(labels(args))
    return tags
train=[x for x in rows if x['split']=='train']
dev=[x for x in rows if x['split']=='dev']
rng=np.random.default_rng(2026)
rng.shuffle(train)
def run(train):
    grams=[features(x['text']) for x in train+dev]
    gold=[labels(x['frame']) for x in train+dev]
    n=len(train)
    frequencies={}
    for sample in grams[:n]:
        for g in sample: frequencies[g]=frequencies.get(g,0)+1
    vocab={g:i for i,g in enumerate(sorted(g for g,c in frequencies.items() if c>=2))}
    tags=sorted(set.union(*gold[:n]))
    x=np.zeros((len(grams),len(vocab)),np.float32)
    for i,row in enumerate(grams):
        for g in row:
            if g in vocab:x[i,vocab[g]]=1
    x/=np.maximum(np.linalg.norm(x,axis=1,keepdims=True),1)
    y=np.array([[t in row for t in tags] for row in gold[:n]],float)
    k=x@x[:n].T
    avg=y.mean(axis=0)
    pred=k[n:]@np.linalg.solve(k[:n]+np.eye(n)*0.15,y-avg)+avg
    def metric(mat):
        inferred=[{t for t,p in zip(tags,row) if p>=.5} for row in mat]
        pairs=list(zip(inferred,gold[n:]))
        return dict(microF1=2*sum(len(p&q) for p,q in pairs)/sum(len(p)+len(q) for p,q in pairs),
                    exact=sum(p==q for p,q in pairs),dev=len(dev))
    return dict(n=n,reachable=sum(g.issubset(tags) for g in gold[n:]),unseen=sorted(set.union(*gold[n:])-set(tags)),constant=metric([avg]*len(dev)),ridge=metric(pred))
data=[run(train[:i]) for i in [len(train)//4,len(train)//2,len(train)]]
print(data)
Path('probe.json').write_text(json.dumps(data,indent=2)+'\n')
