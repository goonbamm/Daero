import os
os.environ['CUDA_VISIBLE_DEVICES']=''
import json,sys,time
from pathlib import Path
from llama_cpp import Llama, LlamaGrammar, __version__
short=os.getenv("SHORT")=="1"
clock=time.perf_counter
path=Path(sys.argv[1])
name=path.stem
prompt=Path('short.txt' if short else 'prompt.txt').read_text().strip()
data={x['id']:x['text'] for x in json.load(open('../instant/sealed.json'))}
data.update({-1:'밑변과 높이를 입력하면 삼각형 넓이를 보여줘.',-2:'처음 0에서 한 번 누르면 3씩 올라가는 버튼과 현재 값을 보여 줘.'})
ids=list(map(int,sys.argv[2:])) or [-1,17,3,-2,7,18]
if short:
    ids=[-1,-2,-3]
    data[-3]='원가에 배송비를 더하고 쿠폰 금액을 빼서 최종 가격을 보여줘.'
if 'gemma' in name.lower():
    prefix='<bos><start_of_turn>user\n'+prompt+'\n'
    suffix='<end_of_turn>\n<start_of_turn>model\n'
else:
    prefix='<|im_start|>system\n'+prompt+'<|im_end|>\n<|im_start|>user\n'
    suffix='<|im_end|>\n<|im_start|>assistant\n'
    if 'qwen3' in name.lower(): suffix+='<think>\n\n</think>\n\n'
t=clock()
m=Llama(model_path=str(path),n_threads=1,n_threads_batch=1,n_gpu_layers=0,n_ctx=1536,n_batch=512,seed=42,verbose=False)
loaded=clock()
def tok(x):return m.tokenize(x.encode(),add_bos=False,special=True)
m.eval(tok(prefix))
print(json.dumps(dict(model=name,size=path.stat().st_size,threads=1,version=__version__,prefix=len(tok(prefix)),load=loaded-t,warm=clock()-loaded)),flush=True)
for i in ids:
    t=clock()
    tokens=tok(prefix+data[i]+suffix)
    pieces=[]
    reason=None
    for part in m.create_completion(prompt=tokens,grammar=LlamaGrammar.from_file("short.gbnf",verbose=False) if short else None,max_tokens=96 if short else 192,temperature=0,stream=True,stop=['<|im_end|>','<end_of_turn>','\nExample:']+([] if short or os.getenv('ALLOW_BLANK') else ['\n\n'])):
        c=part['choices'][0]
        if c['text']:
            if not pieces:first=clock()-t
            pieces.append(c['text'])
        reason=c['finish_reason']
    duration=clock()-t
    out=''.join(pieces)
    print(json.dumps(dict(id=i,goal=data[i],src=('Daero\n' if short else '')+out,tokens=len(tok(out)),ttft=first if pieces else None,seconds=duration,finish=reason),ensure_ascii=False),flush=True)
