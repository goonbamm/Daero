"""Reproduce with CPU-only llama-cpp-python in vocab-only mode."""
import json, sys, math, statistics, zlib, time, hashlib
from pathlib import Path
from llama_cpp import Llama
from codec import learn, encode, decode, PHRASE, PROMPT, HISTORY, LIMIT
from struct import iter_unpack


def dump(obj, name):
    Path(name).write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':')) + '\n')


def stats(v):
    return dict(total=sum(v), mean=round(sum(v)/len(v), 2), median=statistics.median(v),
                p95=sorted(v)[math.ceil(.95*len(v))-1], max=max(v))


pilot = list(map(json.loads, open('../forms/pilot.jsonl')))
groups = {s:[r for r in pilot if r['split']==s] for s in ('train','dev','test')}
groups['devGPT'] = json.load(open('../instant/dev.json'))
groups['blindGPT'] = json.load(open('../instant/items.json'))
train = [r['src'] for r in groups['train']]
assert len(train)==668
book = learn(train)
dump(book, 'book.json')
phrases = {s:i+PHRASE for i,s in enumerate(book)}
book = json.load(open('book.json'))
book_data = Path('book.json').read_bytes()
for mixed in ['', '영문 ß\n🌵😶\u200d🌫️\0', '식사👩‍🚀과 합계=ㄱㄴ|\n😀😀😀가나', '안녕'*1200]:
    assert decode(encode(mixed, mixed[:10], phrases), mixed[:10], book) == mixed

model_path = Path(sys.argv[1])
m = Llama(model_path=str(model_path), vocab_only=True, n_gpu_layers=0, verbose=False)
def nt(s):
    return len(m.tokenize(s.encode('utf8'), add_bos=False, special=False))


summary = dict(tokenizer=model_path.name, vocabulary=m.n_vocab(), actionSpace=LIMIT,
               trainUnique=len(set(train)), phrases=len(phrases), dictionaryBytes=len(book_data),
               dictionaryZlib=len(zlib.compress(book_data,9)), bookSHA256=hashlib.sha256(book_data).hexdigest())
rows = []
recovered = []
for group, data in groups.items():
    for row in data:
        src, text = row['src'], row['text']
        plain = src.encode()
        baseline = zlib.compress(plain, 9)
        assert zlib.decompress(baseline) == plain
        fixed = encode(src, text, phrases, False)
        assert decode(fixed,text,book) == src
        a = time.perf_counter_ns()
        coded = encode(src,text,phrases)
        b = time.perf_counter_ns()
        out = decode(coded,text,book)
        c = time.perf_counter_ns()
        assert out.encode() == plain
        ids = [v for v, in iter_unpack('<H',coded)]
        recovered.append(dict(group=group,id=row['id'],src=out))
        rows.append(dict(group=group,id=row['id'],chars=len(src),raw=len(plain),
                         zlib=len(baseline),tokens=nt(src),fixed=len(fixed)//2,
                         actions=len(ids),packed=len(coded),
                         copiedPrompt=sum(PROMPT<=x<HISTORY for x in ids),
                         copiedHistory=sum(x>=HISTORY for x in ids),
                         encodeUs=round((b-a)/1000),decodeUs=round((c-b)/1000)))
dump(rows, 'counts.json')
dump(recovered, 'recovered.tmp.json')
for name in [*groups,'pilot','gpt','all']:
    subset = [r for r in rows if r['group']==name or name=='all' or
              (name=='pilot' and not r['group'].endswith('GPT')) or
              (name=='gpt' and r['group'].endswith('GPT'))]
    report = {k:stats([r[k] for r in subset]) for k in rows[0] if k not in ('group','id')}
    report.update(n=len(subset),unique=len(set(r['src'] for r in recovered if r['group'] in {v['group'] for v in subset})),
                 le100=sum(r['actions']<=100 for r in subset),le40=sum(r['actions']<=40 for r in subset))
    for label,top,den in [('actionSavingsPct','actions','tokens'),('byteSavingsPct','packed','raw')]:
        report[label]=round(100*(1-report[top]['total']/report[den]['total']),2)
    summary[name]=report
    print(name,report['n'],report['tokens']['mean'],report['actions']['mean'],report['le100'],report['le40'],report['actionSavingsPct'],report['byteSavingsPct'])
Path('summary.json').write_text(json.dumps(summary,indent=2)+'\n')

