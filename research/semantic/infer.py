"""One local CPU process per planner, one inference per supplied string."""
import json, sys
from model import Classifier
model=Classifier(sys.argv[1])
print('{"ready":true}',flush=True)
for line in sys.stdin:
    text=json.loads(line)
    if not isinstance(text,str) or len(text)>512:
        raise ValueError('invalid request')
    print(json.dumps(model(text),ensure_ascii=False,separators=(',',':')),flush=True)
