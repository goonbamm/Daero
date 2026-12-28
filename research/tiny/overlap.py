"""Check complete normalized request strings against tracked text at freeze."""
import json, re, subprocess
from pathlib import Path
def normalize(s): return re.sub("[^가-힣a-z0-9]", "", s.lower())
goals=json.loads((Path(__file__).parent/'goals.json').read_text())
corpus=[]
for f in subprocess.check_output(['git','ls-tree','-r','--name-only','01ac4f9'],text=True).splitlines():
    if f.endswith(('.md','.js','.mjs','.py','.txt','.json','.jsonl','.ts','.html','.csv')):
        content=Path(f).read_text(errors='ignore')
        corpus.append(normalize(content))
print('Files:',len(corpus))
print('Matches:',[i+1 for i,g in enumerate(goals) if any(normalize(g['text']) in f for f in corpus)])
