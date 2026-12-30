"""Offline Kaggle batch. Only requests are appended by pack.py. Never execute model output here."""
import os, time, json, pathlib
os.environ.update(USE_TF="0",USE_FLAX="0",TOKENIZERS_PARALLELISM="false",HF_HUB_OFFLINE="1",TRANSFORMERS_OFFLINE="1")
SYSTEM="""Build a complete functional offline browser mini-app for the user's exact request. Korean UI. Return ONLY an HTML fragment starting with <h2>short Korean title</h2>, followed by your labeled controls, content and a final <script> with working vanilla JavaScript </script>. Our page already styles inputs, buttons, tables and classes card, row, result, secondary, danger. No CSS, markdown or external dependencies. Implement all requirements including edge cases and updates, no placeholders. Use simple explicit controls, type=button, document.getElementById (never implicit globals), textContent for user text, Number for numeric values, correct units, clear results and visible validation. Start with empty records. Write concise code under 2600 tokens. Do not explain."""
def run(rows):
    import torch, transformers
    from transformers import AutoTokenizer,AutoModelForCausalLM
    root=next(p.parent for p in pathlib.Path('/kaggle/input').rglob('config.json') if list(p.parent.glob('*.safetensors')))
    assert torch.cuda.is_available()
    print(root,torch.cuda.get_device_name(),torch.cuda.device_count(),transformers.__version__,flush=True)
    tok=AutoTokenizer.from_pretrained(root,local_files_only=True,padding_side='left')
    if not tok.pad_token:tok.pad_token=tok.eos_token
    model=AutoModelForCausalLM.from_pretrained(root,local_files_only=True,use_safetensors=True,torch_dtype=torch.float16,attn_implementation='sdpa').eval().to('cuda:0')
    def batch(items):
        prompts=[f"<|im_start|>system\n{SYSTEM}<|im_end|>\n<|im_start|>user\n{x['text']}<|im_end|>\n<|im_start|>assistant\n" for x in items]
        x=tok(prompts,padding=True,return_tensors='pt').to('cuda:0')
        t=time.monotonic()
        with torch.inference_mode():
            y=model.generate(**x,do_sample=False,max_new_tokens=3072,use_cache=True,pad_token_id=tok.pad_token_id)[:,x.input_ids.shape[1]:].cpu()
        elapsed=time.monotonic()-t
        for r,tokens in zip(items,y):
            text=tok.decode(tokens,skip_special_tokens=True)
            o=dict(id=r['id'],raw=text,batch_seconds=elapsed,batch=len(items),model=str(root),gpu=torch.cuda.get_device_name(),tokens=len(tok.encode(text,add_special_tokens=False)))
            pathlib.Path(f"app{r['id']:02}.json").write_text(json.dumps(o,ensure_ascii=False))
            print(r['id'],len(text),elapsed,flush=True)
    for i in range(0,len(rows),5):
        batch(rows[i:i+5])

