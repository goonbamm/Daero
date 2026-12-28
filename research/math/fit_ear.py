"""Train only on the annotated training audio. CTC needs no word timestamps.

Use a private output directory. The saved arrays contain only the small
prediction head, never the acoustic encoder, recorded audio or control IDs.
"""
import argparse
from collections import Counter
import json
from pathlib import Path
import random
import time

import numpy as np
import torch
from torch import nn

from ear import render, greedy


def records(folder, available):
    rows = []
    for line in (folder / 'train-labels.jsonl').read_text().splitlines():
        row = json.loads(line)
        group, file = row['group'], row['file']
        if not (group in ('t', 'd') and file.startswith(group) and
                ((group == 't' and file[-1] in '234') or (group == 'd' and file.endswith('5')))):
            raise ValueError("Unexpected label or speaker")
        if render(row['tags'])[0] != row['values']:
            raise ValueError("Unrecoverable labels " + file)
        path = folder / 'train-feats' / (file + '.npy')
        if not path.is_file() and available:
            continue
        x = np.load(path, allow_pickle=False).astype('f')
        if x.ndim != 2 or x.shape[1] != 512 or not np.isfinite(x).all():
            raise ValueError("Invalid feature file")
        rows.append({**row, 'x': torch.from_numpy(x)})
    return [r for r in rows if r['group'] == 't'], [r for r in rows if r['group'] == 'd']


def simplify(tags, labels):
    return [labels.get(t, 1) for t in tags]


def prepare(train, dev, cut):
    counts = Counter(t for r in train for t in r['tags'])
    vocab = ['', '·'] + sorted(t for t, c in counts.items() if t != '·' and (t.startswith('#') or c >= cut))
    mapping = {t: i for i, t in enumerate(vocab)}
    for row in train + dev:
        y = simplify(row['tags'], mapping)
        if len(y) + sum(a == b for a, b in zip(y, y[1:])) > len(row['x']):
            raise ValueError("Too few acoustic frames " + row['file'])
        row['targets'] = torch.tensor(y, dtype=torch.long)
    return vocab


def batches(rows, batch, shuffle=False):
    # Length buckets keep padding small. Training does not consume a dev row.
    ordered = sorted(rows, key=lambda r: len(r['x']) * (random.uniform(.85, 1.15) if shuffle else 1))
    chunks = [ordered[i:i + batch] for i in range(0, len(ordered), batch)]
    if shuffle:
        random.shuffle(chunks)
    for group in chunks:
        frames = [r['x'] for r in group]
        lengths = torch.tensor([len(x) for x in frames])
        x = nn.utils.rnn.pad_sequence(frames, batch_first=True)
        targets = [r['targets'] for r in group]
        yield group, x, lengths, torch.cat(targets), torch.tensor([len(y) for y in targets])


class Ear(nn.Module):
    """Temporal convolutions use 2.5 frames of context per 100 ms."""
    def __init__(self, classes, width=96, depth=3, dropout=.18):
        super().__init__()
        self.lift = nn.Linear(512, width)
        self.blocks = nn.ModuleList(nn.Conv1d(width, width, kernel_size=3, padding=2**i,
                                              dilation=2**i) for i in range(depth))
        self.out = nn.Linear(width, classes)
        self.drop = nn.Dropout(dropout)

    def forward(self, frames, lengths):
        mask = torch.arange(frames.shape[1])[None, :] < lengths[:, None]
        x = self.lift(self.drop(frames * 2.7)).relu() * mask.unsqueeze(-1)
        for conv in self.blocks:
            residual = conv(self.drop(x).transpose(1, 2)).transpose(1, 2)
            x = (x + residual).relu() * mask.unsqueeze(-1)
        return self.out(self.drop(x))


@torch.no_grad()
def evaluate(model, rows, labels):
    model.eval()
    exact = count = seen = 0
    results = []
    for group, x, n, _, _ in batches(rows, 12):
        outputs = model(x, n).numpy()
        for r, one in zip(group, outputs):
            tags = greedy(one[:len(r['x'])], labels)
            numbers, text = render(tags)
            expected = r['values']
            exact += int(numbers == expected)
            count += sum(i == j for i, j in zip(numbers, expected))
            seen += len(expected)
            results.append(dict(file=r['file'], read=text, numbers=numbers, ref=expected))
    return exact, round(count / max(seen, 1), 3), results


def save(model, labels, folder, name):
    data = {k: v.detach().cpu().numpy() for k, v in model.state_dict().items()}
    np.savez(folder / (name + '.npz'), labels=np.array(labels), **data)


def run(args):
    random.seed(19141)
    np.random.seed(19141)
    torch.manual_seed(19141)
    torch.set_num_threads(args.threads)
    train, dev = records(args.directory, args.available)
    if not args.available and (len(train), len(dev)) != (800, 225):
        raise ValueError("Need all training and development recordings")
    labels = prepare(train, dev, args.cut)
    model = Ear(len(labels), args.width, args.depth, args.dropout)
    params = sum(t.numel() for t in model.parameters())
    print("Training", len(train), "development", len(dev), "labels", len(labels),
          "parameters", params, flush=True)
    opt = torch.optim.AdamW(model.parameters(), lr=args.rate)
    schedule = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=args.epochs, eta_min=args.rate * .16)
    criterion = nn.CTCLoss()
    start = time.monotonic()
    for epoch in range(1, args.epochs + 1):
        model.train()
        losses = []
        for _, x, n, y, k in batches(train, args.batch, shuffle=True):
            opt.zero_grad(set_to_none=True)
            logits = model(x, n)
            loss = criterion(logits.log_softmax(-1).transpose(0, 1), y, n, k)
            if not torch.isfinite(loss):
                raise ValueError("Training diverged")
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 3.)
            opt.step()
            losses.append(loss.item())
        schedule.step()
        if epoch == 1 or epoch == args.epochs or epoch % args.every == 0:
            score, fraction, checks = evaluate(model, dev, labels)
            print(epoch, 'loss', round(float(np.mean(losses)), 3), 'lists', score,
                  'digits', fraction, 'seconds', round(time.monotonic() - start, 1), flush=True)
            name = args.name + '-' + str(epoch)
            save(model, labels, args.directory, name)
            (args.directory / (name + '.jsonl')).write_text(''.join(
                json.dumps(row, ensure_ascii=False) + '\n' for row in checks), encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("name")
    parser.add_argument("--available", action="store_true", help="development on an incomplete prefix")
    parser.add_argument("--threads", type=int, default=1)
    parser.add_argument("--batch", type=int, default=12)
    parser.add_argument("--epochs", type=int, default=40)
    parser.add_argument("--every", type=int, default=5)
    parser.add_argument("--width", type=int, default=96)
    parser.add_argument("--depth", type=int, default=3)
    parser.add_argument("--cut", type=int, default=16)
    parser.add_argument("--dropout", type=float, default=.18)
    parser.add_argument("--rate", type=float, default=.003)
    run(parser.parse_args())
