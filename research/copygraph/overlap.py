import json,re,random
from pathlib import Path
from data import sample
def norm(s):
    return re.sub(r'[^가-힣a-z0-9]','',s.lower())
def examples(seed,n):
    r=random.Random(seed)
    for _ in range(n):
        text,w,_=sample(r)
        yield text
        # Match the feature masking RNG consumption in model.dataset.
        for _,kind,_,_ in w:
            if kind>=3:
                r.random()
bank=list(examples(12,12288))+list(examples(391,192))+json.loads(Path('dev.json').read_text())
bank.extend(json.loads(line)['text'] for line in Path('../compact/requests.jsonl').read_text().splitlines())
exact={norm(s) for s in bank}
prompts=json.loads(Path('requests.json').read_text())
assert [p['id'] for p in prompts]==list(range(1,31))
assert len(set(norm(p['text']) for p in prompts))==30
assert all(len(p['checks'])>=2 and norm(p['text']) not in exact for p in prompts)
print('No normalized duplicates',len(prompts),len(bank))
