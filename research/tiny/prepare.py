"""Take lines in order without scoring, searching for or removing failures."""
from data import corpus
import json, re
from pathlib import Path
base = Path(__file__).parent
def normalize(text):
    return re.sub('[^가-힣a-z0-9]', '', text.lower())

train = {normalize(text) for text,_ in corpus()}
goals = []
for line in (base/'author.jsonl').read_text().splitlines():
    batch = json.loads(line)
    lines = [v.strip() for v in batch['text'].splitlines() if v.strip()]
    for text in lines[:6]:
        goals.append(dict(text=text, seed=batch['seed']))
assert len(goals)>0
for i,g in enumerate(goals):
    print(i+1,g['text'])
    assert normalize(g['text']) not in train
assert len({normalize(g['text']) for g in goals})==len(goals)
with (base/'goals.json').open('x') as f:
    json.dump(goals,f,ensure_ascii=False,indent=2)
    f.write('\n')
