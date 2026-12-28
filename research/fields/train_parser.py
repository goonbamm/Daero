"""Fit a local span tagger and two classification heads on CPU.

Use examples.js to produce two files of numeric rows. The trainer only sees
the supplied split. No database contents or table identifiers enter the net.
"""
import argparse
import json
from pathlib import Path
import struct
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F


def load(path):
    with path.open() as source:
        meta = json.loads(next(source))
        rows = list(map(json.loads, source))
    features = len(rows[0][0][0]) - 1
    if len(rows) != meta["count"] or features != 15:
        raise ValueError("Unexpected number of examples or feature size")
    width = max(len(x) for x, _, _, _ in rows)
    x = np.zeros((len(rows), width, 1 + features), 'f')
    y = np.full((len(rows), width), -100, 'i8')
    agg = np.zeros(len(rows), 'i8')
    size = np.zeros(len(rows), 'i8')
    for i, (cells, span, op, count) in enumerate(rows):
        x[i, :len(cells)] = cells
        y[i, :len(cells)] = span
        agg[i] = op
        size[i] = count
    return meta, [torch.from_numpy(v) for v in (x, y, agg, size)]


class Parser(nn.Module):
    """The same encoder supplies a role per token and two whole-query scores."""
    def __init__(self, words, width=48, embedding=17, depth=5, dropout=.12):
        super().__init__()
        self.word = nn.Embedding(words, embedding)
        self.lift = nn.Linear(embedding + 15, width)
        self.convs = nn.ModuleList(
            nn.Conv1d(width, width, kernel_size=3, dilation=k, padding=k)
            for k in (1, 1, 2, 3, 5, 8)[:depth])
        self.local = nn.Linear(width, 11)
        self.context = nn.Linear(width, 9)
        self.drop = nn.Dropout(dropout)

    def forward(self, tokens, mask):
        ids = tokens[:, :, 0].long()
        if self.training:
            ids = ids.masked_fill(torch.rand(ids.shape) < .035, 0)
        x = torch.cat((self.word(ids), tokens[:, :, 1:]), 2)
        x = self.lift(x).relu() * mask.unsqueeze(-1)
        for layer in self.convs:
            update = layer(self.drop(x).transpose(1, 2)).transpose(1, 2)
            x = (x + update).relu() * mask.unsqueeze(-1)
        scores = self.local(self.drop(x))
        decision = self.context(self.drop(x)).masked_fill(~mask.unsqueeze(-1), -1e5).amax(1)
        return scores, decision[:, :6], decision[:, 6:]


def batches(data, batch, shuffle=False):
    length = (data[1] >= 0).sum(1)
    keys = length.float()
    if shuffle:
        keys = keys + 5 * torch.rand(len(length))
    pieces = torch.argsort(keys).split(batch)
    for i in (torch.randperm(len(pieces)).tolist() if shuffle else range(len(pieces))):
        indices = pieces[i]
        width = int(length[indices].max())
        yield [d[indices, :width] if d.ndim > 1 else d[indices] for d in data]


def save(model, vocab, file):
    """Rowwise symmetric int8 arrays and small float biases. No pickles."""
    with file.open("xb") as f:
        words = json.dumps(vocab, ensure_ascii=False, separators=(',', ':')).encode()
        f.write(struct.pack('<4s4I', b'DF01', len(words), model.word.embedding_dim,
                            model.lift.out_features, len(model.convs)))
        f.write(words)
        for layer in (model.word, model.lift, *model.convs, model.local, model.context):
            w = layer.weight.detach().numpy()
            if w.ndim == 3:
                w = w.transpose(0, 2, 1)
            w = w.reshape(len(w), -1)
            scale = np.maximum(np.abs(w).max(axis=1), 1e-7) / 127
            f.write(scale.astype('<f4').tobytes())
            if layer is not model.word:
                f.write(layer.bias.detach().numpy().astype('<f4').tobytes())
            f.write(np.rint(w / scale[:, None]).astype('i1').tobytes())


@torch.no_grad()
def check(model, data):
    model.eval()
    hits = np.zeros(4, 'i8')
    for x, y, a, n in batches(data, 128):
        z, op, count = model(x, y >= 0)
        ok = ((y < 0) | (z.argmax(-1) == y)).all(1)
        right = op.argmax(-1) == a
        complete = count.argmax(-1) == n
        hits += np.array([v.sum().item() for v in (ok, right, complete, ok & right & complete)])
    return hits.tolist()


def run(args):
    torch.set_num_threads(args.threads)
    torch.manual_seed(args.seed)
    meta, train = load(args.directory / 'fit.jsonl')
    val_meta, dev = load(args.directory / 'check.jsonl')
    if meta['vocab'] != val_meta['vocab']:
        raise ValueError("Shared vocabulary required")
    model = Parser(len(meta['vocab']) + 1, width=args.width, depth=args.depth, dropout=args.dropout)
    print("Examples", meta['count'], val_meta['count'], "parameters",
          sum(p.numel() for p in model.parameters()), flush=True)
    optimizer = torch.optim.AdamW(model.parameters(), lr=.003)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, args.epochs, eta_min=.00025)
    start = time.monotonic()
    for epoch in range(1, args.epochs + 1):
        model.train()
        losses = []
        for x, y, a, n in batches(train, args.batch, True):
            optimizer.zero_grad(set_to_none=True)
            if args.unknown:
                # Randomly erase lexical identity for whole field and value
                # spans. Shape and context remain, as with unseen nouns.
                starts = (y == 1) | (y == 3) | ((y >= 5) & (y <= 9))
                flags = torch.rand(y.shape[0], y.shape[1] + 1) < args.unknown
                remove = flags.gather(1, starts.long().cumsum(1)) & (y > 0)
                x[:, :, 0].masked_fill_(remove, 0)
            z, op, count = model(x, y >= 0)
            loss = (F.cross_entropy(z.transpose(1, 2), y)
                    + .22 * F.cross_entropy(op, a) + .14 * F.cross_entropy(count, n))
            if not torch.isfinite(loss):
                raise ValueError("Non-finite loss")
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 2)
            optimizer.step()
            losses.append(loss.item())
        schedule.step()
        if epoch in (1, args.epochs) or epoch % 4 == 0:
            print(epoch, round(float(np.mean(losses)), 5), check(model, dev),
                  round(time.monotonic() - start, 1), flush=True)
            save(model, meta['vocab'], args.directory / (args.name + '-' + str(epoch) + '.bin'))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('directory', type=Path)
    cli.add_argument('name')
    cli.add_argument('--epochs', type=int, default=24)
    cli.add_argument('--width', type=int, default=48)
    cli.add_argument('--depth', type=int, choices=range(1, 7), default=5)
    cli.add_argument('--batch', type=int, default=96)
    cli.add_argument('--threads', type=int, default=2)
    cli.add_argument('--dropout', type=float, default=.12)
    cli.add_argument('--unknown', type=float, default=0.)
    cli.add_argument('--seed', type=int, default=28007)
    run(cli.parse_args())
