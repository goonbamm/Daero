import torch, json, random, time, sys
from torch import nn
import torch.nn.functional as F
torch.manual_seed(76)
random.seed(76)
torch.set_num_threads(1)
data = sorted(map(json.loads, sys.stdin), key=lambda r: len(r['nodes']))
assert len(data) == 1016
ops = [['END', 0]] + [list(x) for x in sorted({(o, a) for r in data for o, a, *_ in r['nodes']})]
values = sorted({v for r in data for _, _, v, *_ in r['nodes']})
D = 48
N = max((len(r['nodes']) for r in data)) + 1
P = max((n[3] for r in data for n in r['nodes'])) + 1

class Model(nn.Module):

    def __init__(self):
        super().__init__()
        self.emb = nn.EmbeddingBag(4096, D, mode='sum')
        self.pos = nn.Embedding(32, D)
        self.enc = nn.TransformerEncoder(nn.TransformerEncoderLayer(D, 4, 96, 0.05, batch_first=True), 2, enable_nested_tensor=False)
        self.slot = nn.Embedding(N, D)
        self.key = nn.Linear(D, D)
        self.fc = nn.Linear(D * 3, 96)
        self.op = nn.Linear(96, len(ops))
        self.link = nn.Linear(96, P)
        self.val = nn.Linear(96, len(values))

    def forward(self, ids, offsets, scale, pad, L):
        B, C = pad.size()
        x = (self.emb(ids, offsets) * scale[:, None]).view(B, C, D) + 0.32 * self.pos.weight[:C]
        x = self.enc(x, src_key_padding_mask=pad)
        q = self.slot.weight[:L].expand(B, L, D)
        s = (q @ self.key(x).transpose(1, 2) / D ** 0.5).masked_fill(pad[:, None, :], -100000.0)
        pool = (x * ~pad[:, :, None]).sum(1) / (~pad).sum(1)[:, None]
        h = F.relu(self.fc(torch.cat([q, s.softmax(-1) @ x, pool[:, None].expand_as(q)], -1)))
        return (self.op(h), self.link(h), s, h)

def batch(rows):
    L = max((len(r['nodes']) for r in rows)) + 1
    C = max((len(r['tokens']) for r in rows))
    target = torch.full((len(rows), L, 4), -100)
    ids, offsets, scale = ([], [], [])
    pad = torch.ones(len(rows), C, dtype=torch.bool)
    for i, r in enumerate(rows):
        pad[i, :len(r['tokens'])] = False
        for t in r['tokens'] + [[0]] * (C - len(r['tokens'])):
            offsets.append(len(ids))
            ids.extend(t)
            scale.append(len(t) ** (-0.5))
        target[i, :len(r['nodes'])] = torch.tensor([[ops.index([o, a]), p, c if c >= 0 else -100, values.index(v) if v else -100] for o, a, v, p, c in r['nodes']])
        target[i, len(r['nodes']), 0] = 0
    return ([torch.tensor(ids), torch.tensor(offsets), torch.tensor(scale), pad, L], target)
batches = [batch(data[i:i + 24]) for i in range(0, len(data), 24)]
net = Model()
print('params', sum((x.numel() for x in net.parameters())), N, P, len(values), len(ops))
optim = torch.optim.AdamW(net.parameters(), lr=0.004)

def ce(y, t):
    return F.cross_entropy(y.flatten(0, 1), t.flatten())
start = time.time()
for epoch in range(1, 101):
    if epoch in (65, 90):
        optim.param_groups[0]['lr'] *= 0.4
    random.shuffle(batches)
    total = 0
    for args, t in batches:
        o, p, s, h = net(*args)
        mask = t[:, :, 3] >= 0
        loss = ce(o, t[:, :, 0]) + 0.55 * ce(p, t[:, :, 1]) + 0.22 * ce(s, t[:, :, 2]) + F.cross_entropy(net.val(h[mask]), t[:, :, 3][mask])
        optim.zero_grad()
        loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 2)
        optim.step()
        total += loss.item()
    print(epoch, round(total / len(batches), 4), round(time.time() - start, 2))
    if epoch in (15, 35, 65, 100):
        net.eval()
        with torch.no_grad():
            parity = []
            for r in data[::100]:
                args, t = batch([r])
                args[-1] = N
                o, p, s, h = net(*args)
                parity.append([r['text'], [y[0].argmax(-1).tolist() for y in (o, p, s, net.val(h))]])
            json.dump(parity, open('parity.json', 'w'), ensure_ascii=False)
            json.dump(dict(epoch=epoch, ops=ops, values=values, weights={k: v.tolist() for k, v in net.state_dict().items()}), open('weights.json', 'w'), ensure_ascii=False, separators=(',', ':'))
        net.train()
