"""Train an event-level Transformer with two masked, relative pointer heads."""
from pathlib import Path
import hashlib
import json
import random
import sys
import time
import torch
from torch import nn
from torch.nn import functional as F

SEED = 24011
WIDTH, HEADS, RADIUS, MAX = 24, 3, 8, 24
OPS = ["sum", "mean", "min", "max", "count"]
SCOPES = ["all", "recent", "ge", "lt", "gt", "le"]
VALUES = ["x", "y", "z"]
ALIASES = [["합계", "누계", "총", "더한값"], ["평균", "평균치", "보통"],
           ["최소", "최저", "짧은"], ["최대", "최고", "긴"], ["건수", "몇번", "횟수"]]
VOCAB = ["pad", *SCOPES, *VALUES, "sep", "topic", "and", "note", *sum(ALIASES, [])]
IDX = {s: i for i, s in enumerate(VOCAB)}


def sample(rng, dev):
    """Render from labeled edges, retaining the absolute endpoint of each edge.
    Hold out graphs containing both a threshold and a window with 3 fields."""
    n = rng.choices([1, 2, 3], [4, 4, 2])[0] if not dev else 3
    seq = ["all", "x"]
    if not dev and rng.random() < .75:
        seq.extend(["x", *VALUES[1:n], rng.choice(["and", "sep", "note"])])
    targets = []
    last_s, last_v = 0, 1
    kinds = rng.choice([["all", "recent"], ["all", *SCOPES[2:]], SCOPES]) if n < 3 else rng.choice([SCOPES[:2], ["all", *SCOPES[2:]]])
    order = ["recent", rng.choice(SCOPES[2:]), "all"]
    if dev:
        rng.shuffle(order)
    for i in range(3 if dev else rng.choice([2, 2, 3, 4])):
        if i:
            seq.extend(rng.choice([[], ["sep"], ["and"], ["note", "sep"]]))
        elif rng.random() < 0.3:
            seq.append("note")
        op = rng.randrange(len(OPS))
        word = rng.choice(ALIASES[op])
        stream = order[i] if dev else rng.choice(kinds)
        attrs = []
        if dev or rng.random() < 0.74:
            attrs.append(stream)
        if n > 1 or rng.random() < 0.45:
            attrs.append(rng.choice(VALUES[:n]))
        rng.shuffle(attrs)
        # Topic marking can put the referenced span AFTER the reducer.
        cut = rng.randrange(len(attrs)) if attrs and rng.random() < 0.46 else len(attrs)
        for j in range(len(attrs) + 1):
            if j == cut:
                q = len(seq)
                seq.append(word)
                if cut < len(attrs):
                    seq.append("topic")
            if j < len(attrs):
                if attrs[j] in SCOPES:
                    last_s = len(seq)
                else:
                    last_v = len(seq)
                seq.append(attrs[j])
        targets.append((q, op, last_s, last_v))
        if cut < len(attrs) and (dev or rng.random() < .65):
            seq.append("sep")
    return seq, targets


def corpus(count, dev, known):
    r = random.Random(SEED + dev)
    tokens = torch.zeros(count, MAX, dtype=torch.long)
    labels = torch.full((count, MAX, 3), -100, dtype=torch.long)
    i = 0
    while i < count:
        seq, targets = sample(r, dev)
        if len(seq) > MAX or tuple(seq) in known:
            continue
        known.add(tuple(seq))
        tokens[i, :len(seq)] = torch.tensor([IDX[w] for w in seq])
        for q, op, s, v in targets:
            labels[i, q] = torch.tensor([op, s, v])
        i += 1
    return tokens, labels


class Edges(nn.Module):
    def __init__(self):
        super().__init__()
        d = WIDTH
        self.embed = nn.Embedding(len(VOCAB), d)
        self.qkv = nn.Linear(d, d * 3)
        self.rel = nn.Embedding(RADIUS * 2 + 1, HEADS)
        self.mix = nn.Linear(d, d)
        self.norm = nn.LayerNorm(d)
        self.up = nn.Linear(d, 2*d)
        self.down = nn.Linear(2*d, d)
        self.final = nn.LayerNorm(d)
        self.op = nn.Linear(d, len(OPS))
        self.edge = nn.Linear(d, 4*12)
        self.offset = nn.Embedding(RADIUS * 2 + 1, 2)

    def forward(self, ids):
        x = self.embed(ids)
        b, t, d = x.shape
        pos = torch.arange(t)
        delta = (pos[None, :] - pos[:, None]).clamp(-RADIUS, RADIUS) + RADIUS
        q, k, v = self.qkv(x).reshape(b,t,3,HEADS,d//HEADS).permute(2,0,3,1,4)
        scores = (q @ k.transpose(-2,-1)) / (d//HEADS)**.5 + self.rel(delta).permute(2,0,1)
        context = scores.masked_fill(ids[:,None,None,:]==0,-1e4).softmax(-1) @ v
        h = self.norm(x + self.mix(context.transpose(1,2).reshape(b,t,d)))
        h = self.final(h + self.down(F.relu(self.up(h))))
        a, z = self.edge(h).reshape(b,t,2,2,12).permute(2,0,3,1,4)
        logits = (a @ z.transpose(-1,-2)) / 12**.5 + self.offset(delta).permute(2,0,1)
        mask = torch.stack(((ids>=1)&(ids<=6), (ids>=7)&(ids<=9)), 1)
        s, v = logits.masked_fill(~mask[:,:,None,:], -1e4).unbind(1)
        return self.op(h), s, v


def main(out):
    out.mkdir()
    torch.set_num_threads(2)
    torch.manual_seed(SEED)
    torch.use_deterministic_algorithms(True)
    known = set()
    x, y = corpus(16384, False, known)
    valid, gold = corpus(1024, True, known)
    net = Edges()
    opt = torch.optim.AdamW(net.parameters(), lr=.004)
    log = []
    start = time.monotonic()
    for epoch in range(16):
        net.train()
        total = 0
        for batch in torch.randperm(len(x)).split(128):
            a, b = x[batch], y[batch]
            pred = net(a)
            loss = sum(F.cross_entropy(p.flatten(0,1), b[:,:,j].flatten()) for j,p in enumerate(pred))
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 1.)
            opt.step()
            total += loss.item()
        net.eval()
        with torch.no_grad():
            pred = net(valid)
            hits = torch.stack([p.argmax(-1) for p in pred],-1)==gold
            acc = hits[gold[:,:,0]!=-100].float().mean(0)
            exact = (hits | (gold==-100)).all(2).all(1).sum().item()
            log.append(dict(epoch=epoch+1,loss=total/(len(x)//128),dev_hits=exact,accuracy=acc.tolist()))
            print(log[-1], flush=True)
    def write(name,obj):
        data = json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode()
        (out/name).write_bytes(data)
        return hashlib.sha256(data).hexdigest()
    sha = write('model.json',dict(vocab=VOCAB,ops=OPS,width=WIDTH,heads=HEADS,radius=RADIUS,
         weights={k:v.tolist() for k,v in net.state_dict().items()}))
    write('training.json',dict(torch=torch.__version__,seed=SEED,train=len(x),dev=len(valid),
        train_edges=int((y[:,:,1:]>=0).sum()),parameters=sum(p.numel() for p in net.parameters()),
        modelSha256=sha,epochs=log,seconds=time.monotonic()-start))
    write('parity.json',dict(tokens=valid[:24].tolist(),logits=[p[:24].tolist() for p in pred]))


if __name__ == "__main__":
    main(Path(sys.argv[1]))
