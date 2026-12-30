from pathlib import Path
import json,sys,hashlib
here=Path(__file__).resolve().parent
src=here/'requests.jsonl'
assert hashlib.sha256(src.read_bytes()).hexdigest()=='70fe9a8cdde1dd7edfc1192630a71f7fe09c99345ce146e7d95595f294f52f9a'
rows=[json.loads(x) for x in src.read_text().splitlines()]
assert [r['id'] for r in rows]==list(range(1,21)) and all(set(r)=={'id','text'} for r in rows)
dest=Path(sys.argv[1])
dest.mkdir()
title='daero blind '+sys.argv[2]
meta=dict(id='goonbamm/'+title.replace(' ','-'),title=title,code_file='run.py',kernel_type='script',language='python',is_private=True,enable_gpu=True,enable_tpu=False,enable_internet=False,dataset_sources=[],competition_sources=[],kernel_sources=[],model_sources=['wowfattie/qwen3-4b-instruct-2507/transformers/default/1'])
(dest/'kernel-metadata.json').write_text(json.dumps(meta))
(dest/'run.py').write_text((here/'infer.py').read_text()+'\nrun('+repr(rows)+')\n')
print(meta['id'])
