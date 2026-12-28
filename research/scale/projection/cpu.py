"""One frozen CPU forward pass per new request. Both selectors share its logits."""

import argparse
import gzip
import hashlib
import json
import sys
from pathlib import Path

import design

sys.path.insert(0, str(design.SCALE / "width"))
import infer as core  # isort: skip


def collect(model, texts):
    value, digest = core.select(model)
    assert digest == design.weight_hash(model)
    net = core.restore(model, value)
    assert all(0 < len(core.base.tokens(text)) <= 48 for text in texts)
    data = {
        "ops": core.base.OPS,
        "scopes": core.base.SCOPES,
        "units": core.base.UNITS,
        "weights": digest,
        "torch": str(core.torch.__version__),
        "cases": [core.reference(net, text) for text in texts],
    }
    return json.dumps(
        data, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).encode()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("model", choices=design.MODELS[1:])
    p.add_argument("dest", type=Path)
    p.add_argument("--development", action="store_true")
    a = p.parse_args()
    if not __debug__ or a.dest.exists():
        p.error("Enable assertions and choose a new file")
    core.torch.set_num_threads(1)
    if a.development:
        tasks = design.read(design.SCALE.parent / "flow/reading.json")
    else:
        design.verify()
        tasks = design.load()
    with a.dest.open("xb") as file:
        raw = collect(a.model, [g["text"] for g in tasks])
        file.write(gzip.compress(raw, compresslevel=6, mtime=0))
    print(a.model, len(tasks), "cached score tensors", hashlib.sha256(raw).hexdigest())
