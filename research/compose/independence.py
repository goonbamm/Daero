"""Check every new prompt against prior developer and archived questions."""
import json,sys,hashlib,re,unicodedata
from pathlib import Path

root=Path(__file__).resolve().parent
dev,parallel,training=map(Path,sys.argv[1:4])
def norm(text):
    return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',text).lower())

def read(path):
    return [json.loads(s) for s in path.read_text().splitlines()]

known=[root/'../semantic/variety.jsonl',root/'../semantic/actions.jsonl',root/'../semantic/results/free/requests.jsonl',root/'../semantic/results/records/requests.jsonl',Path(sys.argv[4]),Path(sys.argv[5]),training,root/'../execute/dev.jsonl',
       dev/'requests.jsonl',root/'../parallel/results/blind/requests.jsonl',
       root/'../execute/results/blind/requests.jsonl',
       root/'../guard/results/free/requests.jsonl',root/'../guard/results/records/requests.jsonl']
items=[row['text'] for path in known for row in read(path)]
prev=set(norm(x) for x in items)
hashes={x['id'] for x in read(parallel)}
for path in map(Path,sys.argv[6:]):
    rows=read(path)
    for r in rows:
        q=r['text']
        assert norm(q) not in prev,r['id']
        assert hashlib.sha256(q.encode()).hexdigest()[:20] not in hashes,r['id']
        prev.add(norm(q))
    print(path.name,len(rows),'new')
print(len(items),'known examples,',len(hashes),'parallel training digests')
