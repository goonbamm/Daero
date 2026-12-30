import json,sys
from pathlib import Path
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent/'semantic'))
from model import Classifier

def load():
    return Classifier('encoder',root/'heads.npz')

if __name__=='__main__':
    model=load()
    print('{"ready":true}',flush=True)
    for line in sys.stdin:
        print(json.dumps(model(json.loads(line))),flush=True)
