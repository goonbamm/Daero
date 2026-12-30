"""Fit byte-pair vocabularies on 80 apps; encode only the other 20 for reporting."""
import base64, json, math, pathlib, collections, os
os.environ.setdefault("TOKENIZERS_PARALLELISM","false")
from tokenizers import Tokenizer,models,trainers
def save(path,x):
    pathlib.Path(path).write_text(json.dumps(x,ensure_ascii=False,separators=(',',':'))+'\n')
import sys,statistics
preview='--dev' in sys.argv
data=json.load(open('scratch.json' if preview else 'corpus.json'))
symbols=[chr(256+i) for i in range(256)]
def totext(b):
    return ''.join(symbols[i] for i in b)
def tobytes(s):
    return bytes(ord(c)-256 for c in s)
def fit(train):
    t=Tokenizer(models.BPE())
    t.train_from_iterator(train,trainer=trainers.BpeTrainer(vocab_size=2048,min_frequency=2,initial_alphabet=symbols,show_progress=False,max_token_length=24))
    return t
def probe(t,train):
    # Small non-neural, interpolated bigram. No held-out updates.
    pairs=collections.defaultdict(collections.Counter)
    counts=collections.Counter()
    for x in train:
        prev=-1
        for y in t.encode(x).ids:
            counts[y]+=1
            pairs[prev][y]+=1
            prev=y
    denom=sum(counts.values())+t.get_vocab_size()*.1
    def score(seq):
        prev=-1
        bits=0.
        for y in seq:
            u=(counts[y]+.1)/denom
            c=pairs[prev]
            bits-=math.log2((c[y]+10*u)/(c.total()+10))
            prev=y
        return round(bits,3)
    return score
books={}
streams=[{} for row in data]
for key in data[0]['bytes']:
    docs=[totext(base64.b64decode(x['bytes'][key])) for x in data]
    folds=[(row['id']-1)%5 if row['set']=='independent' else 5 for row in data]
    for fold in range(6):
        train=[s for i,s in enumerate(docs) if folds[i]!=5 and folds[i]!=fold]
        if not preview: assert len(train)==(80 if fold<5 else 100)
        t=fit(train)
        name=key+str(fold)
        score=probe(t,train)
        model=json.loads(t.to_str())['model']
        vocab=model['vocab']
        merges=[[vocab[a],vocab[b]] for a,b in model['merges']]
        assert len(vocab)==256+len(merges)<=2048
        assert all(vocab[s]==i for i,s in enumerate(symbols))
        assert all(vocab[a+b]==i+256 for i,(a,b) in enumerate(model['merges']))
        books[name]=merges
        for i,f in enumerate(folds):
            if f!=fold: continue
            ids=t.encode(docs[i]).ids
            assert ''.join(t.id_to_token(j) for j in ids)==docs[i]
            streams[i][key]=dict(book=name,ids=ids,probeBits=score(ids))
    print(key)
    for group in ['independent','oracle']:
        sel=[b[key] for a,b in zip(data,streams) if a['set']==group]
        sizes=[len(e['ids']) for e in sel]
        print(group,len(sel),sum(sizes),statistics.median(sizes),round(sum(s['probeBits'] for s in sel)))
save('prep-books.json' if preview else 'books.json',books)
save('prep-streams.json' if preview else 'streams.json',streams)
