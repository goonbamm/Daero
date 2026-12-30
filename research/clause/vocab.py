import json, sys
types = {}
for r in map(json.loads, sys.stdin):
    for op, a, v, *_ in r['nodes']:
        if v:
            types.setdefault(op, set()).add(v)
print(json.dumps({k: sorted(v) for k, v in types.items()}, ensure_ascii=False))
