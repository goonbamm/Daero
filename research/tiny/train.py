"""Train a conditional token language model from random initialization on CPU."""
import json, random, re, sys, time
from pathlib import Path
from collections import Counter, defaultdict
import torch
from torch import nn
from data import corpus

torch.set_num_threads(3)
torch.manual_seed(728)
rng = random.Random(728)
torch.use_deterministic_algorithms(True)
groups = defaultdict(list)
for x,y in corpus():
    groups[y].append(x)

def grams(x):
    s = re.sub('[^가-힣0-9]', '', x)
    return sorted(set(s[i:i+k] for k in [2,3] for i in range(len(s)-k+1)))

freq = Counter(g for xs in groups.values() for x in xs for g in grams(x))
vocab = [''] + sorted(g for g in freq if freq[g]>=3)
ix = {w:i for i,w in enumerate(vocab)}
def tokens(y):
    return re.findall(r'\n| ?[^ \n]+',y)
out = ['<END>','<BEGIN>']+sorted({t for y in groups for t in tokens(y)})
codes = [[1]+[out.index(t) for t in tokens(y)]+[0] for y in groups]
ys = torch.tensor([y+[-1]*(max(map(len,codes))-len(y)) for y in codes])
xs = [[[ix[g] for g in grams(t) if g in ix] for t in examples] for examples in groups.values()]
print(len(xs),len(vocab),len(out),ys.shape)
class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.keys=nn.EmbeddingBag(len(vocab),48,mode='sum',padding_idx=0)
        nn.init.normal_(self.keys.weight,0,.035)
        self.embed=nn.Embedding(len(out),32)
        self.gru=nn.GRU(80,64,batch_first=True)
        self.head=nn.Linear(64,len(out))
    def forward(self,x,y):
        c=self.keys(x).tanh()
        z=torch.cat((self.embed(y.clamp(min=0)),c[:,None].expand(-1,y.size(1),-1)),2)
        return self.head(self.gru(z)[0])

net=Net()
opt=torch.optim.AdamW(net.parameters(),lr=.009)
start=time.monotonic()
for step in range(1901):
    ids=rng.choices(range(len(xs)),k=30)+rng.choices(range(46),k=18)
    data=[]
    for i in ids:
        seq=[g for g in rng.choice(xs[i]) if rng.random()>.12]
        seq+=rng.choices(range(1,len(vocab)),k=rng.randrange(6))
        data.append(seq)
    width=max(map(len,data))
    x=torch.tensor([d+[0]*(width-len(d)) for d in data])
    y=ys[ids]
    target=y[:,1:]
    pred=net(x,y[:,:-1])
    loss=nn.functional.cross_entropy(pred.transpose(1,2),target,ignore_index=-1)
    opt.zero_grad()
    loss.backward()
    torch.nn.utils.clip_grad_norm_(net.parameters(),1)
    opt.step()
    if step==1350:opt.param_groups[0]['lr']=.003
    if step%100==0:
        print(step,round(time.monotonic()-start,1),round(loss.item(),5),int(((pred.argmax(-1)==target)|(target<0)).all(1).sum()),flush=True)
        import base64
        packed=[]
        for p in net.parameters():
            w=p.detach()
            scale=float(w.abs().max())/127
            packed.append([list(w.shape),scale,base64.b64encode((w/scale).round().to(torch.int8).numpy().tobytes()).decode()])
        model=dict(vocab=vocab,tokens=out,weights=packed)
        Path(sys.argv[1]).write_text('export default '+json.dumps(model,ensure_ascii=False,separators=(',',':'))+'\n')
