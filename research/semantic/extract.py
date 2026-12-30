"""Keep the exact upstream input graph up to an E5 transformer layer."""
from pathlib import Path
import onnx, sys, hashlib, shutil
from model import TOKEN, MODEL, digest
root, target = map(Path, sys.argv[1:3])
assert digest(root / 'tokenizer.json') == TOKEN and digest(root / 'model_quantized.onnx') == MODEL
target.mkdir(exist_ok=True, parents=True)
if root != target:
    shutil.copyfile(root / 'tokenizer.json', target / 'tokenizer.json')
for k in map(int, sys.argv[3:]):
    assert 0 < k <= 12
    graph = onnx.load(root / 'model_quantized.onnx')
    g = graph.graph
    output = 'last_hidden_state' if k == 12 else f'/encoder/layer.{k-1}/output/LayerNorm/Add_1_output_0'
    selected = {output}
    keep = []
    for n in reversed(g.node):
        if selected.intersection(n.output):
            keep.append(n)
            selected.update(n.input)
    init = [t for t in g.initializer if t.name in selected]
    del g.node[:], g.initializer[:], g.value_info[:]
    g.node.extend(reversed(keep))
    g.initializer.extend(init)
    g.output[0].name = output
    onnx.checker.check_model(graph)
    dst = target / f'e5-{k}.onnx'
    onnx.save(graph, dst)
    print(k, len(g.node), dst.stat().st_size, digest(dst),flush=True)
