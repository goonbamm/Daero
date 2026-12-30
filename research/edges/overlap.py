"""Inspect representation overlap only after locking predictions. Requires torch."""
from pathlib import Path
import json
import random
from train import SEED, MAX, sample

d = Path(__file__).parent / 'results'
seen = set()
r = random.Random(SEED)
while len(seen) < 16384:
    seq, _ = sample(r,False)
    if len(seq) <= MAX:
        seen.add(tuple(seq))

def skeleton(seq):
    return tuple('q' if w[0] >= '가' else w for w in seq)

shapes = set(map(skeleton,seen))
rows = []
for line in (d/'decisions.jsonl').read_text().splitlines():
    obj = json.loads(line)
    if obj['path'] != 'edges':
        continue
    seq = tuple(t['token'] for t in obj['tokens'])
    rows.append(dict(id=obj['id'], exact=seq in seen, aliases_removed=skeleton(seq) in shapes))
print(json.dumps(rows, indent=2))
