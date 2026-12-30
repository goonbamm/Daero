"""Count reference lengths using each GGUF's native vocabulary. No generation."""
from pathlib import Path
import sys, json, statistics, math
from llama_cpp import Llama

groups = {
    'pilot': list(map(json.loads, open('../forms/pilot.jsonl'))),
    'devGPT': json.load(open('../instant/dev.json')),
    'blindGPT': json.load(open('../instant/items.json'))
}
measures = {}
for spec in json.load(open('models.json')):
    file = next(Path(folder)/spec['filename'] for folder in sys.argv[1:] if (Path(folder)/spec['filename']).exists())
    model = Llama(model_path=str(file), n_gpu_layers=0, vocab_only=True, verbose=False)
    output = measures[file.stem] = {}
    for group, data in groups.items():
        lengths = [len(model.tokenize(r['src'].encode(), add_bos=False, special=False)) for r in data]
        output[group] = dict(n=len(lengths), mean=statistics.mean(lengths), median=statistics.median(lengths),
                             p95=sorted(lengths)[math.ceil(len(lengths)*.95)-1], within192=sum(x<=192 for x in lengths))
        if group=='blindGPT':
            output[group]['subset'] = {r['id']: n for r,n in zip(data,lengths) if r['id'] in (3,7,17,18)}
    model.close()
    print(file.stem, output['blindGPT'], flush=True)
Path('reference-lengths.json').write_text(json.dumps(measures, indent=2)+'\n')
