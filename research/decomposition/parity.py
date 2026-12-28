"""Compare browser inference with PyTorch on 96 seeded, synthetic requests."""

import base64
import json
from pathlib import Path
import subprocess

import torch
from torch.nn.utils.rnn import pad_sequence

from corpus import LABELS, SLOTS, examples
from train import Parser, encode, tokenize


@torch.inference_mode()
def reference(net, text):
    tokens = tokenize(text)
    ids = list(encode(tokens))
    # Use one lookup row per token, reserving index zero for padding.
    table = pad_sequence(
        [torch.tensor(row, dtype=torch.long) for row in [(), *ids]], batch_first=True
    )
    indices = torch.arange(1, len(tokens) + 1)[None]
    numeric = torch.tensor([[word[0].isdigit() for word in tokens]])
    logits, pointers = net(indices, numeric, table)
    probability, winner = pointers[0].softmax(0).max(0)
    return {
        "text": text,
        "tokens": tokens,
        "ids": ids,
        "scores": dict(zip(LABELS, logits[0].sigmoid().tolist())),
        "pointerScores": dict(zip(SLOTS, probability.tolist())),
        "numbers": {
            slot: float(tokens[i - 1]) for slot, i in zip(SLOTS, winner.tolist()) if i
        },
    }


def main():
    torch.set_num_threads(1)
    here = Path(__file__).resolve()
    # Read one snapshot as JSON so both runtimes use exactly the same checkpoint.
    source = (here.parents[2] / "public/graph-weights.js").read_text(encoding="utf-8")
    model = json.loads(source.removeprefix("export default "))
    assert model["labels"] == LABELS and model["slots"] == SLOTS
    state = {}
    for name, (shape, scale, data) in model["weights"].items():
        raw = bytearray(base64.b64decode(data, validate=True))
        state[name] = (
            torch.frombuffer(raw, dtype=torch.int8).reshape(shape).float() * scale
        )
    net = Parser()
    net.load_state_dict(state)
    net.eval()
    cases = [reference(net, text) for text, _, _ in examples(96, 7123)]
    subprocess.run(
        ["node", here.with_suffix(".mjs")],
        input=json.dumps({"model": model, "cases": cases}, allow_nan=False),
        text=True,
        check=True,
    )


if __name__ == "__main__":
    main()
