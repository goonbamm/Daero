"""CPU training, deterministic pairs and signed int8 browser export."""

from collections import Counter
import base64
import json
import math
from pathlib import Path
import random
import sys
import time
import torch
from torch import nn
from corpus import examples, units

D = 48
contextual_stage = len(sys.argv) > 2
STEPS = 1600 if contextual_stage else 3400
torch.set_num_threads(3)
torch.manual_seed(1107)
torch.use_deterministic_algorithms(True)
rng = random.Random(1107)
start = time.monotonic()
pairs = list(examples())


def encoded(s):
    return ["#" if c[0].isdigit() else c for c in units(s)]


def bigrams(x):
    return [a + b for a, b in zip(x, x[1:] + ["$"])]


def vocab(rows, n):
    freq = Counter(t for row in rows for t in row)
    return ["<pad>", "<unk>"] + sorted(k for k, v in freq.items() if v >= n)


chars = vocab((encoded(s) for s, y in pairs), 12)
bis = vocab((bigrams(encoded(s)) for s, y in pairs), 24)
tokens = ["END", "BOS", "COPY"] + sorted(
    {t for s, y in pairs for t in y if isinstance(t, str)}
)
C, B, T = ({t: i for i, t in enumerate(v)} for v in [chars, bis, tokens])
L = len(tokens)
if contextual_stage:
    from context import contextual

    pairs = list(contextual())
print(
    "sizes",
    len(C),
    len(B),
    L,
    len(pairs),
    len({s for s, y in pairs}),
    tokens,
    flush=True,
)


def batch(rows):
    lengths = [len(units(x)) for x, y in rows]
    a = max(lengths)
    b = max(len(y) for s, y in rows) + 1
    cs, bs, ys, ins = [], [], [], []
    for s, y in rows:
        x = encoded(s)
        cs.append([C.get(t, 1) for t in x] + [0] * (a - len(x)))
        bs.append([B.get(t, 1) for t in bigrams(x)] + [0] * (a - len(x)))
        ys.append(
            [L + t if type(t) == int else T[t] for t in y]
            + [0]
            + [-1] * (b - len(y) - 1)
        )
        ins.append(
            [1] + [2 if type(t) == int else T[t] for t in y] + [0] * (b - len(y) - 1)
        )
    return tuple(torch.tensor(x) for x in [cs, bs, ins, ys])


class Pointer(nn.Module):
    def __init__(self):
        super().__init__()
        self.charEmbed = nn.Embedding(len(chars), D)
        self.biEmbed = nn.Embedding(len(bis), D)
        self.srcPos = nn.Embedding(80, D)
        self.outEmbed = nn.Embedding(L, D)
        self.tgtPos = nn.Embedding(32, D)
        for embed in [
            self.charEmbed,
            self.biEmbed,
            self.outEmbed,
            self.srcPos,
            self.tgtPos,
        ]:
            nn.init.normal_(embed.weight, std=0.18 if embed is self.srcPos else 0.36)
        kw = dict(
            d_model=D, nhead=3, dim_feedforward=96, batch_first=True, dropout=0.04
        )
        self.enc = nn.TransformerEncoder(
            nn.TransformerEncoderLayer(**kw), 1, enable_nested_tensor=False
        )
        self.dec = nn.TransformerDecoder(nn.TransformerDecoderLayer(**kw), 2)
        self.lm = nn.Linear(D, L)
        self.ptr = nn.Linear(D, D)

    def forward(self, cs, bs, y):
        mask = cs == 0
        if self.training:
            cs = cs.masked_fill(torch.rand_like(cs, dtype=torch.float) < 0.04, 1)
            bs = bs.masked_fill(torch.rand_like(bs, dtype=torch.float) < 0.08, 1)
        x = self.charEmbed(cs) + self.biEmbed(bs) + self.srcPos.weight[: cs.size(1)]
        memory = self.enc(x, src_key_padding_mask=mask)
        causal = torch.ones(y.size(1), y.size(1), dtype=torch.bool).triu(1)
        t = self.outEmbed(y) + self.tgtPos.weight[: y.size(1)]
        out = self.dec(t, memory, tgt_mask=causal, memory_key_padding_mask=mask)
        ptr = (self.ptr(out) @ memory.transpose(-1, -2)) / math.sqrt(D)
        return torch.cat((self.lm(out), ptr.masked_fill(mask[:, None, :], -1e4)), 2)


net = Pointer()
if contextual_stage:
    src = json.loads(Path(sys.argv[2]).read_text().removeprefix("export default "))
    assert src["tokens"] == tokens and src["chars"] == chars and src["bis"] == bis
    net.load_state_dict(
        {
            k: torch.frombuffer(bytearray(base64.b64decode(raw)), dtype=torch.int8)
            .view(shape)
            .float()
            * scale
            for k, (shape, scale, raw) in src["weights"].items()
        }
    )
print("parameters", sum(p.numel() for p in net.parameters()), flush=True)
opt = torch.optim.AdamW(net.parameters(), lr=0.002, betas=(0.9, 0.98))
dev = list((contextual if contextual_stage else examples)(seed=739, size=256))


def export(step):
    weights = {}
    for k, w in net.state_dict().items():
        scale = max(float(w.abs().max()) / 127, 1e-10)
        weights[k] = [
            list(w.shape),
            scale,
            base64.b64encode(
                (w / scale).round().to(torch.int8).numpy().tobytes()
            ).decode(),
        ]
    out = dict(chars=chars, bis=bis, tokens=tokens, weights=weights, step=step)
    Path(sys.argv[1]).write_text(
        "export default "
        + json.dumps(out, separators=(",", ":"), ensure_ascii=False)
        + "\n"
    )


def batches():
    while True:
        rng.shuffle(pairs)
        for i in range(0, len(pairs) - 640, 640):
            chunk = sorted(pairs[i : i + 640], key=lambda p: len(p[0]) + len(p[1]))
            for j in range(0, 640, 40):
                yield batch(chunk[j : j + 40])


for step, (cs, bs, ins, ys) in zip(range(1, STEPS + 1), batches()):
    lr = (
        (0.0014 if contextual_stage else 0.003)
        * min(1, step / 150)
        * (0.16 + 0.84 * (1 + math.cos(math.pi * step / STEPS)) / 2)
    )
    opt.param_groups[0]["lr"] = lr
    opt.zero_grad()
    logits = net(cs, bs, ins)
    loss = nn.functional.cross_entropy(logits.transpose(1, 2), ys, ignore_index=-1)
    loss.backward()
    nn.utils.clip_grad_norm_(net.parameters(), 1)
    opt.step()
    if step == 1 or step % 200 == 0:
        net.eval()
        with torch.no_grad():
            c, b, y, target = batch(dev)
            ok = (net(c, b, y).argmax(-1) == target) | (target < 0)
            print(
                step,
                round(time.monotonic() - start, 1),
                round(loss.item(), 5),
                int(ok.all(1).sum()),
                int((~ok).sum()),
                flush=True,
            )
            export(step)
        net.train()
