"""Pipe Flow's int8 reference logits to node research/wiring/js-parity.mjs."""

import json
import sys
from pathlib import Path

import torch

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from fit import base, install


@torch.inference_mode()
def reference(model, text):
    words = base.tokens(text)
    rows = list(base.encode(words))
    width = max(map(len, rows))
    table = torch.tensor([list(w) + [0] * (width - len(w)) for w in [(), *rows]])
    pred = model(torch.arange(1, len(words) + 1)[None], table)
    op, scope, unit, start, end, *args = [q[0].tolist() for q in pred]
    return {
        "tokens": words,
        "text": text,
        "op": op,
        "scope": scope,
        "unit": unit,
        "start": start,
        "end": end,
        "args": args,
    }


if __name__ == "__main__":
    torch.set_num_threads(1)
    install("teacher")
    path = HERE.parents[1] / "public/flow-weights.js"
    weights = json.loads(path.read_text().removeprefix("export default "))
    assert weights["step"] == 576
    model = base.load(path)
    # Same development set as train.py, plus numeric and 48-token boundary cases.
    texts = [text for text, _ in base.stream(384, 772)]
    texts.extend(
        ["가격 2,000원에 10% 할인해서 10명으로 나눠 내고 싶어", "길이 " * 47 + "합계"]
    )
    json.dump(
        {"model": weights, "cases": [reference(model, text) for text in texts]},
        sys.stdout,
        ensure_ascii=False,
        allow_nan=False,
    )
