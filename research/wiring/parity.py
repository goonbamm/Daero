"""Send quantized model reference logits to js-parity.mjs via stdin."""

import json
import sys
from pathlib import Path

import torch
from corpus import stream, tokens
from train import encode, load

torch.set_num_threads(1)
path = Path(__file__).resolve().parents[2] / "public/wiring-weights.js"
model = load(path)


@torch.inference_mode()
def reference(text):
    words = tokens(text)
    rows = list(encode(words))
    width = max(map(len, rows))
    table = torch.tensor([list(w) + [0] * (width - len(w)) for w in [(), *rows]])
    pred = model(torch.arange(1, len(words) + 1)[None], table)
    a, b, c, d, e, *args = [q[0].tolist() for q in pred]
    return {
        "tokens": words,
        "text": text,
        "op": a,
        "scope": b,
        "unit": c,
        "start": d,
        "end": e,
        "args": args,
    }


if __name__ == "__main__":
    extra = [
        "가격 2,000원에 10% 할인해서 10명으로 나눠 내고 싶어",
        "길이 " * 47 + "합계",
    ]
    json.dump(
        [reference(s) for s in [*[text for text, g in stream(94, 772)], *extra]],
        sys.stdout,
        ensure_ascii=False,
    )
