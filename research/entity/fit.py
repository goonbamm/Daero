"""Train on authored goals only. No held-out packet access."""
from pathlib import Path
import json,sys,re
import numpy as np
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent/'semantic'))
from model import Encoder, unit, digest, TOKEN

def grams(t):
    s=re.sub('[^가-힣a-z0-9]','',t.lower())
    return {s[i:i+n]:w for n,w in [(1,.38),(2,1.),(3,.7)] for i in range(len(s)-n+1)}

def fit(out):
    out.mkdir()
    data=[json.loads(s) for s in (root/'goals.jsonl').read_text().splitlines()]
    assert len({x['text'] for x in data})==len(data)
    labels=sorted({x['label'] for x in data})
    y=np.eye(len(labels))[[labels.index(x['label']) for x in data]]
    enc=Encoder(3)
    assert digest(enc.file.parent/'tokenizer.json')==TOKEN
    encoded=[enc(x['text']) for x in data]
    assert not any(t for _,t in encoded)
    h=np.stack([x for x,_ in encoded])
    center=h.mean(0)
    e=unit(h-center)
    docs=[grams(x['text']) for x in data]
    keys=sorted(set().union(*docs))
    chars=unit(np.array([[x.get(k,0.) for k in keys] for x in docs]))
    def weights(x):
        return x.T@np.linalg.solve(x@x.T+.35*np.eye(len(data)),y)
    np.savez(out/'heads.npz',labels=labels,center=center,encoder=weights(e).astype('float32'),depth=3,model=digest(enc.file))
    (out/'char.json').write_text(json.dumps(dict(labels=labels,w=dict(zip(keys,weights(chars).round(7).tolist()))),ensure_ascii=False,separators=(',',':')))
    print(len(data),labels,len(keys),e.shape,digest(enc.file))
if __name__=='__main__':
    fit(Path(sys.argv[1]))
