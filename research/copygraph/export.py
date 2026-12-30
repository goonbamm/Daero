import json
from pathlib import Path
import torch as t
from model import Net
from data import ops
binary=dict(add=('합계','A+B'),sub=('차액','A-B'),mul=('곱','A*B'),div=('나눈값','B==0?0:A/B'),
            pct=('비율값','A*B/100'),avg=('평균','(A+B)/2'),max=('최댓값','max(A,B)'),min=('최솟값','min(A,B)'),
            gap=('남은값','A-B'),rate=('비율','B==0?0:A/B*100'))
comparison={'ge':'>=','gt':'>','lt':'<','le':'<='}
actions={'inc':'추가','dec':'차감','reset':'초기화'}
def load():
    t.set_num_threads(1)
    net=Net()
    net.load_state_dict(t.load(Path(__file__).with_name('weights.pt'),map_location='cpu',weights_only=True))
    return net.eval()

from data import lex,particles
net=load()
def save(name, obj):
    Path(name+'.json').write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n')
save('weights',{k:v.tolist() for k,v in net.state_dict().items()})
save('vocab',dict(ops=ops,lex=lex,particles=particles,binary=binary,comparison=comparison,actions=actions))
with t.inference_mode():
    checks=[]
    for n in (1,8,23,48,96):
        x=t.randint(0,25,(1,n,2),generator=t.Generator().manual_seed(n))
        o,s=net(x)
        checks.append(dict(x=x[0].tolist(),tags=o[0].argmax(-1).tolist(),scores=s[0].tolist()))
    save('parity',checks)
