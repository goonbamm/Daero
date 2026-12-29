"""Fit only the small pooling head. No encoder fine-tuning or ASR transcripts."""

import argparse
import hashlib
import json
import time
from pathlib import Path

import numpy as np
import torch
from corpus import read
from head import QUERY, WIDTHS, Head, labels, plan
from torch import nn
from torch.nn import functional as F

HERE = Path(__file__).parent


class Direct(nn.Module):
    def __init__(self, width, center, scale):
        super().__init__()
        self.register_buffer("center", torch.tensor(center))
        self.register_buffer("scale", torch.tensor(scale))
        self.project = nn.Linear(512, width)
        self.query = nn.Linear(width, QUERY, bias=False)
        self.out = nn.ModuleList([nn.Linear(width, n) for n in WIDTHS])

    def forward(self, x, lens):
        z = (x - self.center) * self.scale
        h = F.relu(self.project(F.dropout(z, 0.12, self.training)))
        mask = torch.arange(h.size(1))[None, :] >= lens[:, None]
        att = self.query(h).transpose(1, 2).masked_fill(mask[:, None, :], -torch.inf)
        pooled = F.dropout(torch.bmm(att.softmax(-1), h), 0.12, self.training)
        return [layer(pooled[:, i]) for i, layer in enumerate(self.out)]


def fit(args):
    torch.manual_seed(args.seed)
    torch.set_num_threads(1)
    clock = time.process_time()
    rows = read(HERE / "goals.jsonl") + read(HERE / "extra.jsonl")
    rows = [r for r in rows if r["split"] in ("train", "dev", "negative")]
    train = [i for i, r in enumerate(rows) if r["split"] != "dev"]
    dev = [i for i, r in enumerate(rows) if r["split"] == "dev"]
    assert len(dev) == 32 and len(train) == 648
    audio = {}
    xs = []
    for r in rows:
        with np.load(args.cache / (r["id"] + ".npz"), allow_pickle=False) as f:
            xs.append(f["x"])
            audio[r["id"]] = str(f["sha256"])
    assert len(set(audio.values())) == len(audio)
    all_frames = np.vstack([xs[i] for i in train])
    model = Direct(80, all_frames.mean(axis=0), 1 / (0.05 + all_frames.std(axis=0)))
    del all_frames
    y = torch.tensor([labels(r["target"]) for r in rows])
    inputs = nn.utils.rnn.pad_sequence([torch.tensor(x) for x in xs], batch_first=True)
    lens = torch.tensor(list(map(len, xs)))
    opt = torch.optim.AdamW(model.parameters(), lr=0.0025, weight_decay=0.015)
    history = []
    best = (-1, -float("inf"))
    for epoch in range(1, 41):
        model.train()
        for ids in torch.tensor(train)[torch.randperm(len(train))].split(32):
            n = len(ids)
            length = lens[ids].clone()
            target = y[ids].clone()
            # Short prefixes do not yet justify a complete app. Modest right
            # truncation also avoids training only on the artificial flush.
            short = torch.rand(n) < 0.12
            length -= 8 * torch.randint(0, 3, (n,))
            length[short] = (
                lens[ids[short]] * (0.10 + torch.rand(int(short.sum())) * 0.22)
            ).long()
            length.clamp_(min=8)
            target[short, :-1] = -1
            target[short, -1] = 0
            logits = model(inputs[ids, : length.max()], length)
            loss = sum(
                F.cross_entropy(output, target[:, j], ignore_index=-1, reduction="sum")
                / n
                for j, output in enumerate(logits)
            )
            opt.zero_grad(set_to_none=True)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            opt.step()
        if epoch == 30:
            opt.param_groups[0]["lr"] = 0.0006
        if epoch % 5:
            continue
        model.eval()
        with torch.no_grad():
            outputs = model(inputs[dev], lens[dev])
            predictions = [plan(u, True)[0] for u in torch.cat(outputs, dim=1).numpy()]
            val_loss = sum(
                F.cross_entropy(out, y[dev, i]).item() for i, out in enumerate(outputs)
            )
        hits = sum(p == rows[i]["target"] for i, p in zip(dev, predictions))
        stats = {
            "epoch": epoch,
            "dev": hits,
            "loss": round(val_loss, 6),
            "per_slot": [
                int((out.argmax(1) == y[dev, i]).sum()) for i, out in enumerate(outputs)
            ],
        }
        history.append(stats)
        print(stats, flush=True)
        if (hits, -val_loss) > best:
            best = (hits, -val_loss)
            selected = epoch
            state = {k: x.detach().clone() for k, x in model.state_dict().items()}
    args.output.mkdir(parents=True, exist_ok=True)
    path = args.output / "direct.npz"
    np.savez(path, **{k: x.numpy() for k, x in state.items()})
    model.load_state_dict(state)
    check = Head(path)
    with torch.no_grad():
        ref = torch.cat(model(inputs[dev], lens[dev]), dim=1).numpy()
    errors = []
    for i, gold in zip(dev, ref):
        st = check.stream()
        for j in range(0, len(xs[i]), 8):
            st.accept(xs[i][j : j + 8])
        errors.append(float(abs(st.logits - gold).max()))
        assert plan(st.logits, True)[0] == plan(gold, True)[0]
    assert max(errors) < 0.001
    details = {
        "seed": args.seed,
        "torch": torch.__version__,
        "train": len(train),
        "negative": sum(rows[i]["target"] is None for i in train),
        "dev": len(dev),
        "parameters": sum(p.numel() for p in model.parameters()),
        "selected": selected,
        "history": history,
        "cpuSeconds": round(time.process_time() - clock, 3),
        "maxError": max(errors),
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "pcmHashes": audio,
    }
    (args.output / "training.json").write_text(json.dumps(details, indent=2) + "\n")
    print({k: v for k, v in details.items() if k not in ["history", "pcmHashes"]})


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("cache", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--seed", type=int, default=403)
    fit(p.parse_args())
