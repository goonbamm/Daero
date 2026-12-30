"""Offline ridge probes for a frozen pretrained encoder, balanced held-out split."""
import hashlib,json,time,sys
from pathlib import Path
from collections import defaultdict
import numpy as np
from model import Encoder,char_features,features,digest
root=Path(__file__).resolve().parent
dst=Path(sys.argv[1])
dst.mkdir(exist_ok=True,parents=True)
rows=[json.loads(line) for k in ['variety','actions'] for line in (root/(k+'.jsonl')).read_text().splitlines()]
texts=[r['text'] for r in rows]
groups=defaultdict(list)
for i,r in enumerate(rows):
    groups[r['label']].append(i)
labels=sorted(groups)
assert len(set(texts))==len(rows)==399
sha=lambda i: hashlib.sha256(texts[i].encode()).hexdigest()
dev=np.array([i for k in labels for i in sorted(groups[k],key=sha)[:2]])
train=np.array([i for i in range(len(rows)) if i not in dev])
y=np.eye(len(labels))[[labels.index(r['label']) for r in rows]]
chars=np.stack(list(map(char_features,texts)))
def ridge(x,y):
    x=x.astype('float64')
    return (x.T@np.linalg.solve(x@x.T+.3*np.eye(len(x)),y)).astype('float32')
records=[]
timings={}
for depth in (3,6,12):
    start=time.perf_counter()
    enc=Encoder(depth)
    cold=time.perf_counter()-start
    H=[]
    ms=[]
    for idx in [*train,*dev,*dev,*dev]:
        t=time.perf_counter_ns()
        v,truncated=enc(texts[idx])
        ms.append((time.perf_counter_ns()-t)/1e6)
        assert not truncated
        H.append(v)
    cycle=np.concatenate((train,dev))
    hidden=np.stack(H[:len(rows)])[np.argsort(cycle)]
    latency=np.asarray(ms[len(train):])
    p95=lambda x:float(np.sort(x)[int(np.ceil(len(x)*.95))-1])
    summary=dict(loadSeconds=cold,n=len(latency),p50=float(np.median(latency)),p95=p95(latency),model=digest(enc.file),bytes=enc.file.stat().st_size)
    timings[depth]=summary
    for kind in ['lexical','encoder','semantic']:
        x=features(chars,hidden,hidden[train].mean(0),kind)
        coef=ridge(x[train],y[train])
        pred=x[dev]@coef
        summary[kind]=int(np.sum(pred.argmax(1)==y[dev].argmax(1)))
        for i,v in zip(dev,pred):
            records.append(dict(depth=depth,kind=kind,text=texts[i],label=rows[i]['label'],top=[[labels[j],float(v[j])] for j in np.argsort(-v)[:3]]))
    np.save(dst/f'features-{depth}.npy',hidden)
    print(depth,summary,flush=True)
ok=[k for k,s in timings.items() if s['p95']<=5]
pick=min(ok,key=lambda k:(-max(timings[k]['semantic'],timings[k]['encoder']),timings[k]['p95'])) if ok else min(timings,key=lambda k:timings[k]['p95'])
# Refit with the recorded depth when rebuilding on a different machine.
if len(sys.argv)>2:
    pick=int(sys.argv[2])
hidden=np.load(dst/f'features-{pick}.npy')
center=hidden.mean(0)
heads={kind:ridge(features(chars,hidden,center,kind),y) for kind in ['lexical','encoder']}
np.savez_compressed(dst/'heads.npz',labels=labels,center=center,depth=pick,model=timings[pick]['model'],**heads)
report=dict(heldout=len(dev),train=len(train),refit=len(rows),depth=pick,classes=labels,weights={k:dict(shape=list(v.shape),sha256=hashlib.sha256(v.tobytes()).hexdigest()) for k,v in heads.items()},results=timings)
(dst/'selection.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
(dst/'development.jsonl').write_text(''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in records))
print('selected',pick,flush=True)
