"""Optional acoustic rejection experiment on the same recordings as the main head.

Use auxiliary phrase labels *only in training*. Each detector may fire at any
observed position. No transcript, tokens or regular expressions at inference.
"""

import argparse
import json
import random
import re
import time
from pathlib import Path

import numpy as np
import torch
from common import sha
from fit import get_rows
from targets import OP
from torch import nn
from torch.nn import functional as F

# Broad classes defined on the training grammar, including missing fields.
INVALID = (
    r"미만|이하|넘지않|보다작|보다낮|보다적|안되|이안되|더작|더낮|낮은것|보다짧|까지",
    r"같은것|뺀나머지|딱|일치|제외|정확히|같을때|같은경우",
    r"삼십|오십|사십|십[일이삼사오육칠팔구]|스물[한두세네다]|서른|마흔|다섯|백|천|아홉|다른수",
    r"최소|최솟|최저|가장작|제일작|가장적|가장낮|제일낮|가장가벼|가장짧|최단",
    r"건수|개수|몇개|몇번|횟수|세어|세줘|개인지|건인지|총몇",
    r"중간|중앙|편차|최빈|비율|분포|표준|퍼센트|비교|차이|순위",
    r"순서|정렬|순으로|번째|하위|상위|순위|좋은팀|높은팀|어느팀|어떤팀|팀이여|팀이어",
    r"총합[이가]|합계[가를].*(?:팀만|경우)|총액이|합친다음|평균낸다음|평균이|최댓값이|평균점수|누계가|최대값이",
    r"어제|오늘|주말|주간|매주|이번달|내일|이번주|지난|오전|오후|월요일|월별|최근|일주일|마지막|첫기록",
    r"직원|제품|사람별|과목|학생|종목|동아리|장소|날짜|요일|이름별|사진|설명|나이",
    r"비용|거리|온도|기온|평점|가격|지출|매출|속도|길이|수량|크기|넓이",
    r"두배|세배|절반|반올림|오를빼|곱하|곱해|나누기|비교|차감|두수|누르",
    r"저장해|전송|보내|올려|수정|삭제|엑셀|달력|알림|진동|울려|읽어|번역|추출|변환|알람",
    r"한번에|같이|둘다|두개|차례로|따로따로|랑|하고.*도|하나더",
)
VALID = (
    "점수",
    "시간",
    "금액",
    "무게",
    "팀",
    *OP.values(),
    "넘|초과|보다큰|보다많|보다긴",
    "이상|부터|포함",
    "열|십",
    "이십|스물|스무",
)


def tags(row):
    bad = row["target"] is None
    text = re.sub(r"[^가-힣]", "", row["text"])
    labels = [bool(bad and re.search(expr, text)) for expr in INVALID]
    positive = [bool(re.search(expr, text)) for expr in VALID]
    labels.extend([bad and (sum(positive[:4]) > 1), bad and (sum(positive[5:8]) > 1)])
    return [float(v) for v in [bad, *labels, *positive]]


class Corpus:
    def __init__(self, rows, args, stats=None):
        self.rows = rows
        self.x = []
        self.before = []
        self.hashes = {}
        for r in rows:
            folder = args.old if r["id"].startswith(("more", "train")) else args.work
            with np.load(
                folder / "cache" / (r["id"] + ".npz"), allow_pickle=False
            ) as f:
                self.hashes[r["id"]] = str(f["sha256"])
                self.before.append(int(f["before"]) // 8)
                frames = torch.from_numpy(f["x"]).view(-1, 2, 512)
                self.x.append(frames.mean(1))
        if stats is None:
            total = sum(x.sum(0, dtype=torch.float64) for x in self.x)
            power = sum(x.square().sum(0, dtype=torch.float64) for x in self.x)
            n = sum(len(x) for x in self.x)
            mean = total / n
            scale = 1.0 / (0.07 + (power / n - mean.square()).clamp_min(0).sqrt())
            stats = (mean.float(), scale.float())
        self.stats = stats
        for x in self.x:
            x.sub_(stats[0]).mul_(stats[1])
        self.length = torch.tensor([len(x) for x in self.x])
        self.y = torch.tensor([tags(r) for r in self.rows])
        self.augment = False

    def context(self, seed):
        self.augment = True
        self.rng = random.Random(seed)
        by_task = {}
        by_field = {}
        for i, r in enumerate(self.rows):
            if r["target"]:
                by_task.setdefault(tuple(r["target"]), []).append(i)
                by_field.setdefault(r["target"][0], []).append(i)
        self.donors = []
        for r in self.rows:
            if r["target"]:
                self.donors.append(by_task[tuple(r["target"])])
            else:
                f = next((w for w in by_field if w in r["text"]), None)
                self.donors.append(by_field.get(f, []))

    def sample(self, i):
        # Context augmentation is local to the training set. A prefix/suffix
        # of another supported request supplies extra framing to both classes.
        x = self.x[i]
        if not self.donors[i] or self.rng.random() >= 0.60:
            return x
        other = self.x[self.rng.choice(self.donors[i])]
        n = min(max(6, self.rng.randint(55, 84) - len(x)), len(other) // 2, 34)
        if self.rng.random() < 0.5:
            return torch.cat([other[:n], x])
        return torch.cat([x[:-3], other[-n:]])

    def batches(self, train=False):
        nb = len(self.rows)
        order = (self.length + (torch.rand(nb) * 20 if train else 0)).argsort()
        sections = order.split(80)
        for ix in torch.randperm(len(sections)) if train else range(len(sections)):
            ids = sections[ix]
            values = (
                [self.sample(i) for i in ids.tolist()]
                if train and self.augment
                else [self.x[i] for i in ids]
            )
            x = nn.utils.rnn.pad_sequence(values, batch_first=True)
            yield ids, x, torch.tensor(list(map(len, values))), self.y[ids]


class Detector(nn.Module):
    def __init__(self, d, n):
        super().__init__()
        self.reduce = nn.Linear(512, d)
        self.norm = nn.LayerNorm(d)
        self.local = nn.Linear(d * 3, d)
        self.hit = nn.Linear(d, n - 1)
        self.final = nn.Sequential(
            nn.Linear(2 * d + n - 1, 48), nn.ReLU(), nn.Dropout(0.14), nn.Linear(48, 1)
        )

    def forward(self, x, length, all_steps=False):
        x = F.dropout(x, 0.17, self.training)
        h = F.relu(self.norm(self.reduce(x)))
        a = F.pad(h[:, :-1], (0, 0, 1, 0))
        b = F.pad(h[:, :-3], (0, 0, 3, 0))
        h = F.relu(self.local(torch.cat([b, a, h], -1))) + 0.4 * h
        h = F.dropout(h, 0.17, self.training)
        z = self.hit(h)
        if all_steps:
            largest = torch.cummax(h, dim=1).values
            mean = h.cumsum(dim=1) / torch.arange(1, h.shape[1] + 1)[None, :, None]
            hits = torch.cummax(z, dim=1).values
        else:
            pad = torch.arange(h.shape[1])[None, :, None] >= length[:, None, None]
            largest = h.masked_fill(pad, -torch.inf).amax(1)
            mean = h.masked_fill(pad, 0).sum(1) / length[:, None]
            hits = z.masked_fill(pad, -torch.inf).amax(1)
        # A rare local inconsistency and a missing concept are different
        # evidence. The readout can use both across an arbitrary prefix.
        out = self.final(torch.cat([largest, mean, hits], -1))
        return torch.cat([out, hits], -1)


def score(logit, gold):
    accept = logit[~gold.bool()]
    reject = logit[gold.bool()]
    auc = float(((reject[:, None] - accept[None]) > 0).float().mean())
    return {
        "AUROC": round(auc, 6),
        "true": int((accept < 0).sum()),
        "false": int((reject < 0).sum()),
        "falseAt90": int((reject <= torch.quantile(accept, 0.90)).sum()),
    }


@torch.no_grad()
def evaluate(net, dev):
    net.eval()
    logits = torch.zeros(len(dev.rows))
    sequences = {}
    for ids, x, n, _ in dev.batches():
        z = net(x, n, True)[:, :, 0]
        for i, j in enumerate(ids):
            r = dev.rows[j]
            value = z[i, n[i] - 1]
            logits[j] = value
            sequences[r["id"]] = torch.cat(
                [z[i, 3 : 4 * dev.before[j] : 4], value[None]]
            ).numpy()
    return score(logits, dev.y[:, 0]), sequences


def fit(args, *, dataset=None):
    torch.manual_seed(args.seed)
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    training, dev = get_rows("full") if dataset is None else dataset
    train = Corpus(training, args)
    probe = Corpus(dev, args, train.stats)
    if args.context:
        train.context(args.seed)
    assert not set(train.hashes.values()) & set(probe.hashes.values())
    model = Detector(args.width, train.y.shape[1])
    count = sum(x.numel() for x in model.parameters())
    assert count <= 110000
    args.output.mkdir(exist_ok=True, parents=True)
    opt = torch.optim.AdamW(model.parameters(), lr=0.003, weight_decay=0.015)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, args.epochs, eta_min=0.0003)
    neg_weight = (
        ((1 - train.y.mean(0)) / train.y.mean(0).clamp_min(0.001)).sqrt().clamp(1, 10)
    )
    neg_weight[0] = 2.0
    history = []
    best = (-1, -1)
    t = time.process_time()
    print(count, train.y.sum(0), flush=True)
    for epoch in range(1, args.epochs + 1):
        model.train()
        for ids, x, n, y in train.batches(True):
            # Remove up to 320 ms of stream flush on some examples.
            length = torch.maximum(n - torch.randint(0, 5, n.shape), torch.tensor(4))
            pred = model(x, length)
            loss = F.binary_cross_entropy_with_logits(
                pred, y, pos_weight=neg_weight, reduction="none"
            )
            cost = loss[:, 0].mean() + args.aux * loss[:, 1:].mean()
            opt.zero_grad(set_to_none=True)
            cost.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 2.0)
            opt.step()
        sched.step()
        metrics, series = evaluate(model, probe)
        entry = {"epoch": epoch, **metrics, "cpuSec": round(time.process_time() - t, 2)}
        history.append(entry)
        print(entry, flush=True)
        rank = (metrics["AUROC"], -metrics["falseAt90"])
        if rank > best:
            best = rank
            selected = epoch
            np.savez(
                args.output / "guard.npz",
                **{k: v.numpy() for k, v in model.state_dict().items()},
                center=train.stats[0].numpy(),
                scale=train.stats[1].numpy(),
            )
            np.savez(args.output / "dev.npz", **series)
        card = {
            "type": "guard",
            "train": len(training),
            "seed": args.seed,
            "aux": args.aux,
            "context": args.context,
            "parameters": count,
            "width": args.width,
            "epochs": args.epochs,
            "selected": selected,
            "history": history,
            "audio": sha(
                json.dumps({**train.hashes, **probe.hashes}, sort_keys=True).encode()
            ),
            "sha256": sha((args.output / "guard.npz").read_bytes()),
        }
        (args.output / "history.json").write_text(json.dumps(card, indent=2) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for field in ("old", "work", "output"):
        p.add_argument(field, type=Path)
    p.add_argument("--width", type=int, default=80)
    p.add_argument("--epochs", type=int, default=16)
    p.add_argument("--seed", type=int, default=6583)
    p.add_argument("--context", action="store_true")
    p.add_argument("--aux", type=float, default=2.5)
    fit(p.parse_args())
