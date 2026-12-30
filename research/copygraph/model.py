import torch as t
from torch import nn
import torch.nn.functional as F
import time,random,json
from data import ops,words,sample
class Net(nn.Module):
    def __init__(self):
        super().__init__()
        d=48
        self.emb=nn.Embedding(40,d)
        self.tail=nn.Embedding(40,d)
        self.pos=nn.Linear(16,d)
        self.register_buffer('wave',t.arange(96)[:,None]/(1.7**t.arange(8)))
        self.register_buffer('delta',(t.arange(96)[None,:]-t.arange(96)[:,None]).clamp(-16,16)+16)
        self.enc=nn.TransformerEncoder(nn.TransformerEncoderLayer(d,4,96,dropout=0.05,batch_first=True),2,enable_nested_tensor=False)
        self.op=nn.Linear(d,len(ops))
        self.qk=nn.Linear(d,96)
        self.bias=nn.Embedding(33,2)
        self.none=nn.Linear(d,2)
    def forward(self,x):
        b,n=x.shape[:2]
        a=self.wave[:n]
        h=self.emb(x[:,:,0])+self.tail(x[:,:,1])+self.pos(t.cat([a.sin(),a.cos()],-1))
        pad=x[:,:,0]==39
        h=self.enc(h,src_key_padding_mask=pad)
        q,k=self.qk(h).reshape(b,n,2,2,24).permute(2,0,3,1,4)
        score=q@k.transpose(-2,-1)/5+self.bias(self.delta[:n,:n]).permute(2,0,1)
        score=score.masked_fill(pad[:,None,None,:],-1e4)
        return self.op(h),t.cat((self.none(h).transpose(1,2).unsqueeze(-1),score),-1).transpose(1,2)
def tensor(w):
    return t.tensor([z[1:3] for z in w])
def batch(data):
    n=max(len(x) for x,y in data)
    x=t.full((len(data),n,2),39);y=t.full((len(data),n,3),-100)
    for i,(a,b) in enumerate(data):
        x[i,:len(a)]=a;y[i,:len(b)]=b
    return x,y
def dataset(seed,count):
    r=random.Random(seed);out=[]
    for _ in range(count):
        _,w,targets=sample(r)
        x=tensor(w)
        for i,(_,kind,_,_) in enumerate(w):
            if kind>=3 and r.random()<(.45 if kind>=25 else .04):x[i,0]=0
        out.append((x,t.tensor(targets)))
    return out
def train():
    t.manual_seed(182);t.set_num_threads(3)
    net=Net()
    print(sum(p.numel() for p in net.parameters()),flush=True)
    opt=t.optim.AdamW(net.parameters(),lr=.003)
    val=batch(dataset(391,192))
    r=random.Random(4)
    data=sorted(dataset(12,12288),key=lambda a:len(a[0]))
    groups=[data[i:i+48] for i in range(0,len(data),48)]
    start=time.time()
    for epoch in range(4):
        net.train();r.shuffle(groups)
        for g in groups:
            x,y=batch(g);o,e=net(x)
            ce=F.cross_entropy(o.flatten(0,1),y[:,:,0].flatten())
            keep=y[:,:,0]>0
            loss=ce+F.cross_entropy(e[keep].flatten(0,1),(y[:,:,1:][keep]+1).flatten())
            opt.zero_grad();loss.backward();nn.utils.clip_grad_norm_(net.parameters(),1);opt.step()
        net.eval()
        with t.inference_mode():
            x,y=val;o,e=net(x);m=y[:,:,0]>0
            ok=(o.argmax(-1)==y[:,:,0])|(y[:,:,0]==-100)
            links=(e.argmax(-1)-1==y[:,:,1:]).all(-1)|~m
            print(epoch,round(time.time()-start,2),float(ok[m].float().mean()),float(links[m].float().mean()),float((ok&links).all(-1).float().mean()),flush=True)
        t.save(net.state_dict(),'weights.pt')
if __name__=='__main__':train()
