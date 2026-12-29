"""CPU training graphs for causal, parameter-bounded acoustic alternatives."""

import torch
from targets import STRIDE, WIDTH, WIDTHS, N
from torch import nn
from torch.nn import functional as F


class Causal(nn.Module):
    """Single pre-norm block with four ALiBi slopes. There is no future attention."""

    def __init__(self):
        super().__init__()
        self.norm = nn.LayerNorm(WIDTH)
        self.qkv = nn.Linear(WIDTH, 3 * WIDTH)
        self.skip = nn.Linear(WIDTH, WIDTH)
        self.norm2 = nn.LayerNorm(WIDTH)
        self.up = nn.Linear(WIDTH, WIDTH * 2)
        self.down = nn.Linear(WIDTH * 2, WIDTH)
        slopes = torch.tensor([0.01, 0.04, 0.13, 0.4])
        self.register_buffer("slope", slopes)

    def forward(self, x):
        b, t, d = x.shape
        q, k, v = self.qkv(self.norm(x)).view(b, t, 3, 4, d // 4).permute(2, 0, 3, 1, 4)
        pos = torch.arange(t)
        delta = pos[None, :] - pos[:, None]
        bias = (self.slope[:, None, None] * delta[None, :, :]).masked_fill(
            delta > 0, -torch.inf
        )
        y = F.scaled_dot_product_attention(q, k, v, attn_mask=bias)
        z = x + self.skip(y.transpose(1, 2).reshape(b, t, d))
        return z + self.down(F.relu(self.up(self.norm2(z))))


class Net(nn.Module):
    def __init__(self, kind, center, scale):
        super().__init__()
        self.kind = kind
        self.register_buffer("center", torch.tensor(center))
        self.register_buffer("scale", torch.tensor(scale))
        self.project = nn.Linear(512, WIDTH)
        self.local = nn.Linear(WIDTH * 2, WIDTH)
        self.norm = nn.LayerNorm(WIDTH)
        if kind == "channels":
            # A short unit or comparison can carry more information than
            # most of the utterance. Learn independent detectors before
            # pooling, and retain the mean for broader context.
            self.detectors = nn.Linear(WIDTH, WIDTH)
            self.readout = nn.Sequential(
                nn.Linear(2 * WIDTH, WIDTH),
                nn.ReLU(),
                nn.Dropout(0.14),
                nn.Linear(WIDTH, sum(WIDTHS)),
            )
            return
        if kind == "gru":
            self.memory = nn.GRU(WIDTH, WIDTH, batch_first=True)
        if kind == "causal":
            self.memory = Causal()
        if kind == "slots":
            self.key = nn.Linear(WIDTH, WIDTH // 2)
            self.slots = nn.Parameter(torch.randn(N, WIDTH // 2) * 0.12)
        else:
            self.score = nn.Linear(WIDTH, N)
        self.out = nn.ModuleList([nn.Linear(WIDTH, n) for n in WIDTHS[:-1]])
        # The reject decision may use multiple frames and multiple slots.
        self.support = nn.Sequential(
            nn.Linear((N + 1) * WIDTH, 64),
            nn.ReLU(),
            nn.Dropout(0.15),
            nn.Linear(64, 2),
        )

    def tokens(self, x):
        b, t, _ = x.shape
        x = F.dropout((x - self.center) * self.scale, 0.13, self.training)
        p = F.relu(self.project(x)).view(b, t // STRIDE, STRIDE, WIDTH).amax(2)
        lag = F.pad(p[:, :-1], (0, 0, 1, 0))
        h = self.norm(p + F.relu(self.local(torch.cat([lag, p], dim=-1))))
        if self.kind == "gru":
            y, _ = self.memory(h)
            h = h + y
        elif self.kind == "causal":
            h = self.memory(h)
        return h

    def forward(self, x):
        h = self.tokens(x)
        if self.kind == "channels":
            k = 8 // STRIDE
            # Clipping bounds exp over a whole 14-second turn. The log of
            # the *mean* evidence avoids growing with utterance length.
            count = torch.arange(k, h.shape[1] + 1, k)[None, :, None]
            hits = self.detectors(h).clamp(-12, 12).exp()
            peaks = (hits.cumsum(1)[:, k - 1 :: k] / count).log()
            mean = h.cumsum(1)[:, k - 1 :: k] / count
            return self.readout(torch.cat([peaks, mean], -1))
        if self.kind == "slots":
            # One round of competition over learned slots for each token,
            # then independently normalize over observed time. No reassignment of past tokens.
            votes = F.linear(self.key(h), self.slots)
            w = (2 * votes).softmax(-1) + 1e-6
        else:
            w = self.score(h).clamp(-12, 12).exp()
        b, t, d = h.shape
        k = 8 // STRIDE
        # One prefix after every Zipformer update. Same sums as the streaming implementation.
        weighted = (w.unsqueeze(-1) * h.unsqueeze(2)).reshape(b, t // k, k, N, d).sum(2)
        mass = w.reshape(b, t // k, k, N).sum(2)
        pooled = weighted.cumsum(1) / mass.cumsum(1).unsqueeze(-1)
        averages = h.cumsum(1)[:, k - 1 :: k] / torch.arange(k, t + 1, k)[None, :, None]
        pooled = F.dropout(pooled, 0.15, self.training)
        decision = self.support(torch.cat([pooled.flatten(2), averages], -1))
        return torch.cat(
            [*[layer(pooled[:, :, i]) for i, layer in enumerate(self.out)], decision],
            -1,
        )
