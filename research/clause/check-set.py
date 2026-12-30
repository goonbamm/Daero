import json, unicodedata, re

def normalize(s):
    return re.sub(r'[^가-힣a-z0-9]', '', unicodedata.normalize('NFC', s).lower())

seen = {normalize(json.loads(line)['text']) for line in open('../forms/pilot.jsonl')}
rows = json.load(open('requests.json'))
assert [r['id'] for r in rows] == list(range(1, 21))
assert all(len(r['checks']) == 2 and all(r['checks']) for r in rows)
fresh = {normalize(r['text']) for r in rows}
assert len(fresh) == 20 and not fresh.intersection(seen)
print('20 unique after normalization, no exact overlap with pilot')
