"""Train a parallel semantic parser from scratch on CPU and export int8."""

import base64, json, random, re, sys, time, unicodedata
from pathlib import Path
from functools import lru_cache
import torch
from torch import nn
from corpus import examples, LABELS, SLOTS, GROUPS, HOLD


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
    return ids


def tokenize(s):
    s = re.sub(r"(?<=\d),(?=\d)", "", unicodedata.normalize("NFC", s).lower())
    return re.findall(r"[가-힣a-z]+|[0-9]+(?:\.[0-9]+)?", s)[:48]


def encode(tokens):
    def key(i):
        return "#" if tokens[i][0].isdigit() else tokens[i]

    # Provide adjacent lexical context for binding a literal to a slot.
    for i, w in enumerate(tokens):
        seq = features(key(i))
        if w[0].isdigit():
            for j in (i - 1, i + 1, i + 2):
                if 0 <= j < len(tokens):
                    seq = seq + features(key(j))
        yield tuple(seq)


class Parser(nn.Module):
    def __init__(self):
        super().__init__()
        self.embed = nn.Embedding(8192, 32, padding_idx=0)
        self.pos = nn.Embedding(48, 32)
        nn.init.normal_(self.embed.weight, std=0.23)
        with torch.no_grad():
            self.embed.weight[0].zero_()
        nn.init.normal_(self.pos.weight, std=0.035)
        self.block = nn.TransformerEncoderLayer(32, 2, 64, 0.05, batch_first=True)
        self.head = nn.Linear(32, len(LABELS))
        self.point = nn.Linear(32, len(SLOTS))
        nn.init.constant_(self.head.bias, -2.0)
        nn.init.constant_(self.point.bias, -1.0)

    def forward(self, ids, numeric, table):
        mask = ids == 0
        ids = table[ids]
        if self.training:
            ids = ids.masked_fill(torch.rand_like(ids, dtype=torch.float) < 0.09, 0)
        x = self.embed(ids).sum(2) / (ids != 0).sum(2, keepdim=True).clamp(min=1).sqrt()
        x = self.block(x + self.pos.weight[: x.size(1)], src_key_padding_mask=mask)
        labels = self.head(x).masked_fill(mask[:, :, None], -1e4).logsumexp(1)
        pointer = self.point(x).masked_fill(~numeric[:, :, None], -1e4)
        return labels, nn.functional.pad(pointer, (0, 0, 1, 0))


def export(net, path, step):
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
    out = dict(labels=LABELS, groups=GROUPS, slots=SLOTS, weights=weights, step=step)
    Path(path).write_text(
        "export default " + json.dumps(out, separators=(",", ":")) + "\n"
    )


def main():
    torch.set_num_threads(3)
    torch.manual_seed(752)
    torch.use_deterministic_algorithms(True)
    rng = random.Random(752)
    t = time.monotonic()
    vocab = {(): 0}

    def prepare(stream):
        data = []
        for s, tags, numbers in stream:
            assert not any(p <= set(tags) for p in HOLD)
            tokens = tokenize(s)
            ids = [vocab.setdefault(k, len(vocab)) for k in encode(tokens)]
            numeric = [t[0].isdigit() for t in tokens]
            tags = set(tags)
            data.append(
                (
                    ids,
                    numeric,
                    [float(k in tags) for k in LABELS],
                    [
                        tokens.index(str(numbers[k])) + 1 if k in numbers else 0
                        for k in SLOTS
                    ],
                )
            )
        return data

    from context import contextual

    finetune = len(sys.argv) > 2
    stream = contextual if finetune else examples
    train = prepare(stream())
    dev = prepare(stream(384, 18))
    width = max(map(len, vocab))
    table = torch.tensor([list(k) + [0] * (width - len(k)) for k in vocab])

    def build(rows):
        ids, num, tags, slots = zip(*rows)
        length = max(map(len, ids))
        pad = lambda l, v: torch.tensor([x + [v] * (length - len(x)) for x in l])
        return pad(ids, 0), pad(num, False), torch.tensor(tags), torch.tensor(slots)

    # Fixed shape buckets avoid repeatedly padding every batch to 48 tokens.
    train.sort(key=lambda x: len(x[0]))
    batches = [build(train[k : k + 48]) for k in range(0, len(train), 48)]
    val = build(dev)
    net = Parser()
    if finetune:
        model = json.loads(
            Path(sys.argv[2]).read_text().removeprefix("export default ")
        )
        assert model["labels"] == LABELS and model["slots"] == SLOTS
        net.load_state_dict(
            {
                k: torch.frombuffer(bytearray(base64.b64decode(raw)), dtype=torch.int8)
                .view(shape)
                .float()
                * scale
                for k, (shape, scale, raw) in model["weights"].items()
            }
        )
    print(
        "parameters",
        sum(p.numel() for p in net.parameters()),
        "examples",
        len(train),
        "features",
        len(vocab),
        width,
        flush=True,
    )
    opt = torch.optim.AdamW(net.parameters(), lr=0.003)
    epochs = 3 if finetune else 4
    schedule = torch.optim.lr_scheduler.OneCycleLR(
        opt,
        0.0025 if finetune else 0.005,
        epochs * len(batches),
        pct_start=0.08,
        final_div_factor=3,
    )
    step = 0
    for epoch in range(epochs):
        rng.shuffle(batches)
        for ids, num, y, slots in batches:
            step += 1
            opt.zero_grad()
            logits, pt = net(ids, num, table)
            loss = nn.functional.binary_cross_entropy_with_logits(
                logits, y, pos_weight=torch.tensor(2.0)
            ) + 0.26 * nn.functional.cross_entropy(pt, slots)
            loss.backward()
            nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            schedule.step()
            if step == 1 or step % 240 == 0:
                net.eval()
                with torch.no_grad():
                    i, j, y0, s0 = val
                    a, b = net(i, j, table)
                    ok = (a > 0) == y0.bool()
                    ptr = b.argmax(1) == s0
                    print(
                        step,
                        round(time.monotonic() - t, 2),
                        round(loss.item(), 5),
                        int(ok.all(1).sum()),
                        int(ptr.all(1).sum()),
                        int((ok.all(1) & ptr.all(1)).sum()),
                        flush=True,
                    )
                    export(net, sys.argv[1], step)
                net.train()


if __name__ == "__main__":
    main()
