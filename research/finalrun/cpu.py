"""Supplementary local quantized run, no edits. Not scored toward GPU gate."""
import os,sys,json,time
from pathlib import Path
from llama_cpp import Llama
from infer import SYSTEM
from render import render
dest=Path(sys.argv[2]);dest.mkdir(exist_ok=True)
llm=Llama(model_path=sys.argv[1],n_ctx=4096,n_threads=3,n_threads_batch=3,verbose=False,seed=23)
for r in map(json.loads,Path('requests.jsonl').read_text().splitlines()):
    id=r['id']
    if len(sys.argv)>3 and id not in map(int,sys.argv[3:]):continue
    name=f'app{id:02}'
    if (dest/(name+'.json')).exists():continue
    prompt=f"<|im_start|>system\n{SYSTEM}<|im_end|>\n<|im_start|>user\n{r['text']}<|im_end|>\n<|im_start|>assistant\n"
    ids=llm.tokenize(prompt.encode(),special=True)
    t=time.monotonic()
    with (dest/(name+'.partial')).open('x') as f:
        for ev in llm.create_completion(prompt=ids,stream=True,temperature=0,repeat_penalty=1,max_tokens=3072,stop=['<|im_end|>']):
            f.write(ev['choices'][0]['text']);f.flush()
    raw=(dest/(name+'.partial')).read_text()
    obj=dict(id=id,raw=raw,seconds=time.monotonic()-t,model=Path(sys.argv[1]).name)
    (dest/(name+'.json')).write_text(json.dumps(obj,ensure_ascii=False))
    (dest/(name+'.html')).write_text(render(raw))
    print(name,len(raw),obj['seconds'],flush=True)
