import json,sys,math,statistics,pathlib
from llama_cpp import Llama
model=Llama(model_path=sys.argv[1],vocab_only=True,verbose=False)
def count(s):return len(model.tokenize(s.encode(),add_bos=False,special=False))
def summary(xs):
    a=sorted(xs)
    return dict(median=statistics.median(a),p95=a[math.ceil(.95*len(a))-1],maximum=max(a),total=sum(a))
stats=json.load(open("stats.json"))
for row,item in zip(stats,json.load(open("items.json")),strict=True):
    assert row['id']==item['id']
    row['tokens']=count(item['src'])
    row['expandedTokens']=count(row['program'])
out=dict(tokenizer=pathlib.Path(sys.argv[1]).name)
for name,data in [('all',stats),('complete',[r for r in stats if r['passed']])]:
    if data:
        out[name]={k:summary([r[k] for r in data]) for k in ['chars','lines','bytes','expandedChars','tokens','expandedTokens']}
out['ms']=summary([r['ms'] for r in json.load(open('timings.json'))['samples']])
print(out)
for name,obj in [('summary',out),('stats',stats)]:
    pathlib.Path(name+'.json').write_text(json.dumps(obj,ensure_ascii=False,indent=2)+'\n')
