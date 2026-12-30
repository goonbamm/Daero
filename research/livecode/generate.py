from llama_cpp import Llama
from pathlib import Path
import time, sys
llm=Llama(model_path=sys.argv[1], n_ctx=4096,n_threads=4,n_threads_batch=4,n_gpu_layers=0,verbose=False,seed=23)
prompt="""You are writing just the core pure JavaScript inventory transition for a weekly planner. Output only JS, no prose. Implement function consume(stock, need, day) where stock is a plain object keyed by ingredient, each value {qty,expiry,extra,pack,price}; expiry is last edible integer day index inclusive. extra is usable loose quantity from previous purchases, never expires this week. need maps ingredient names to total amounts needed for this day's meal. All ingredients exist in stock. Consume edible original qty first, then extra, then buy whole packs if needed, retaining excess as extra. Never mutate inputs, keep expired qty for later waste scoring. Return {stock:updatedStock,cost:totalCostForToday,bought:mapOfPacksBoughtToday}. No examples or other functions."""
request=Path('request.txt').read_text()
start=time.monotonic()
prefix="function consume(stock, need, day) {\n"
tokens=llm.tokenize(f"<|im_start|>user\n{request}\n{prompt}<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n```javascript\n{prefix}".encode(),special=True)
print(prefix,end='')
for ev in llm.create_completion(prompt=tokens,stream=True,max_tokens=500,temperature=0,stop=['<|im_end|>','```']):
    print(ev['choices'][0]['text'],end='',flush=True)
print(time.monotonic()-start,file=sys.stderr)
