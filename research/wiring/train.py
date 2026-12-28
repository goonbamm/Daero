"""Train a parallel DAG predictor from random initialization and export int8 weights."""

import base64
import json
import math
import random
import sys
import time
from functools import lru_cache
from pathlib import Path

import torch
from corpus import HOLD, OPS, SCOPES, UNITS, N, labels, stream, tokens
from torch import nn
from torch.nn import functional as F


@lru_cache(None)
def features(word):
    word = "^" + word[:18] + "$"
    ids = []
    for n in (1, 2, 3):
        skip = int(n == 1)
        for i in range(skip, len(word) - n + 1 - skip):
            h = 2166136261
            for c in word[i : i + n]:
                h = ((h ^ ord(c)) * 16777619) & 0xFFFFFFFF
            ids.append(h % 8191 + 1)
    return tuple(ids)


def encode(words):
    base = [features("#" if w[0].isdigit() else w) for w in words]
    for i, word in enumerate(words):
        seq = base[i]
        if word[0].isdigit():
            for j in (i - 1, i + 1, i + 2):
                if 0 <= j < len(words):
                    seq += base[j]
        yield seq


class Wiring(nn.Module):
    def __init__(self):
        super().__init__()
        self.embed = nn.Embedding(8192, 24, padding_idx=0)
        self.project = nn.Linear(24, 32, bias=False)
        self.pos = nn.Embedding(48, 32)
        self.block = nn.TransformerEncoderLayer(32, 2, 64, 0.05, batch_first=True)
        self.query = nn.Embedding(16, 32)
        self.decoder = nn.TransformerDecoderLayer(32, 2, 64, 0.05, batch_first=True)
        self.op = nn.Linear(32, len(OPS))
        self.scope = nn.Linear(32, len(SCOPES))
        self.unit = nn.Linear(32, len(UNITS))
        self.start = nn.Linear(32, 32, bias=False)
        self.end = nn.Linear(32, 32, bias=False)
        self.args = nn.ModuleList(nn.Linear(32, 32, bias=False) for _ in range(3))
        nn.init.normal_(self.embed.weight, std=0.22)
        nn.init.zeros_(self.embed.weight[0])
        nn.init.normal_(self.pos.weight, std=0.025)

    def forward(self, ids, table):
        pad = ids == 0
        seq = table[ids]
        if self.training:
            seq = seq.masked_fill(torch.rand_like(seq, dtype=torch.float) < 0.07, 0)
        pooled = (
            self.embed(seq).sum(2) / (seq != 0).sum(2, keepdim=True).clamp(min=1).sqrt()
        )
        x = self.block(
            self.project(pooled) + self.pos.weight[: ids.size(1)],
            src_key_padding_mask=pad,
        )
        z = self.decoder(
            self.query.weight.expand(ids.size(0), -1, -1),
            x,
            memory_key_padding_mask=pad,
        )

        def point(layer, target):
            return layer(z) @ target.transpose(1, 2) / math.sqrt(32)

        return [
            self.op(z),
            self.scope(z),
            self.unit(z),
            point(self.start, x).masked_fill(pad[:, None], -1e4),
            point(self.end, x).masked_fill(pad[:, None], -1e4),
            *(point(layer, z) for layer in self.args),
        ]


def export(net, path, step):
    weights = {}
    for key, x in net.state_dict().items():
        scale = max(x.abs().max().item() / 127, 1e-10)
        raw = (x / scale).round().clamp(-127, 127).to(torch.int8).numpy().tobytes()
        weights[key] = [list(x.shape), scale, base64.b64encode(raw).decode()]
    data = {
        "ops": OPS,
        "units": UNITS,
        "scopes": SCOPES,
        "step": step,
        "weights": weights,
    }
    Path(path).write_text(
        "export default "
        + json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        + "\n"
    )


def load(path):
    data = json.loads(Path(path).read_text().removeprefix("export default "))
    net = Wiring()
    assert data["ops"] == OPS and data["scopes"] == SCOPES and data["units"] == UNITS
    net.load_state_dict(
        {
            k: torch.frombuffer(bytearray(base64.b64decode(raw)), dtype=torch.int8)
            .view(shape)
            .float()
            * scale
            for k, (shape, scale, raw) in data["weights"].items()
        }
    )
    return net.eval()


def targets(nodes):
    rows = []
    for x in nodes:
        op = x["op"]
        i = x.get("at", -100)
        rows.append(
            [
                OPS.index(op),
                SCOPES.index(x["scope"]) if op != "none" else -100,
                UNITS.index(x["unit"]) if op in ("input", "param", "fixed") else -100,
                i,
                i,
                *x["args"],
                *([-100] * (3 - len(x["args"]))),
            ]
        )
    return rows


def train(path, n=N, epochs=5, init=None):
    t = time.monotonic()
    torch.set_num_threads(3)
    torch.manual_seed(403)
    torch.use_deterministic_algorithms(True)
    rng = random.Random(403)
    vocab = {(): 0}

    def data(it):
        result = []
        for text, g in it:
            assert not any(p <= labels(g) for p in HOLD)
            ids = [vocab.setdefault(w, len(vocab)) for w in encode(tokens(text))]
            result.append((ids, targets(g)))
        return result

    def batch(rows):
        d = max(len(x) for x, y in rows)
        return (
            torch.tensor([x + [0] * (d - len(x)) for x, y in rows]),
            torch.tensor([y for x, y in rows]),
        )

    generator = stream
    if init:
        from augment import augment

        generator = augment
    rows = data(generator(n))
    rows.sort(key=lambda row: len(row[0]))
    batches = [batch(rows[i : i + 64]) for i in range(0, n, 64)]
    del rows
    valid = batch(data(generator(384, 772)))
    width = max(map(len, vocab))
    table = torch.tensor([list(x) + [0] * (width - len(x)) for x in vocab])
    net = load(init).train() if init else Wiring()
    print(
        "params",
        sum(p.numel() for p in net.parameters()),
        "rows",
        n,
        "vocab",
        len(vocab),
        "width",
        width,
        flush=True,
    )
    opt = torch.optim.AdamW(net.parameters(), lr=0.003)
    schedule = torch.optim.lr_scheduler.OneCycleLR(
        opt,
        0.0018 if init else 0.004,
        epochs * len(batches),
        pct_start=0.09,
        final_div_factor=5,
    )
    with torch.no_grad():
        valids = valid[1] != -100
    cls = torch.ones(len(OPS))
    cls[0] = 0.28
    step = 0
    for epoch in range(epochs):
        rng.shuffle(batches)
        for ids, y in batches:
            step += 1
            opt.zero_grad(set_to_none=True)
            losses = []
            for i, (out, weight) in enumerate(
                zip(net(ids, table), [1, 0.35, 0.32, 0.12, 0.12, 0.32, 0.32, 0.13])
            ):
                gold = y[:, :, i].reshape(-1)
                loss = F.cross_entropy(
                    out.flatten(0, 1),
                    gold,
                    weight=cls if i == 0 else None,
                    reduction="sum",
                )
                losses.append(weight * loss / (gold != -100).sum().clamp(min=8))
            loss = sum(losses)
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            schedule.step()
            if step == 1 or step % 300 == 0 or step % len(batches) == 0:
                net.eval()
                with torch.no_grad():
                    p = torch.stack(
                        [a.argmax(-1) for a in net(valid[0], table)], dim=-1
                    )
                    ok = ((p == valid[1]) | ~valids).all(1)
                    print(
                        "step",
                        step,
                        "seconds",
                        round(time.monotonic() - t, 2),
                        "loss",
                        round(float(loss), 4),
                        "exact/384",
                        int(ok.all(1).sum()),
                        "op scope field start end args",
                        ok.sum(0).tolist(),
                        flush=True,
                    )
                    export(net, path, step)
                net.train()


if __name__ == "__main__":
    if len(sys.argv) == 3:
        train(sys.argv[1], 18048, 3, sys.argv[2])
    else:
        train(sys.argv[1], *map(int, sys.argv[2:]))
