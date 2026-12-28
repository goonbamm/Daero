"""Exact input and output overlap. No semantic near-duplicate claims."""
import json, re
from pathlib import Path
from data import corpus

def normalize(s):
    return re.sub('[^가-힣a-z0-9]', '', s.lower())

def read(name):
    return json.loads(Path(__file__).with_name(name).read_text())

pairs = corpus()
train = {normalize(x) for x, y in pairs}
targets = {y for x, y in pairs}
test = {normalize(q['text']) for q in read('goals.json')}
predictions = [r['source'] for r in read('alone.json') if r['source']]
print('Train pairs, unique prompts and targets:', len(pairs), len({x for x,y in pairs}), len(targets))
print('Exact normalized prompt matches:', len(train & test))
print('Accepted outputs, unique outputs, training matches:',len(predictions),len(set(predictions)),sum(y in targets for y in predictions))
assert not (train & test)
assert len(predictions) == 6 and set(predictions) <= targets
