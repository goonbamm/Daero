"""Prefix invariance, numerical parity, constant memory and training-label checks."""

import json
import tempfile
from pathlib import Path
from types import SimpleNamespace

import numpy as np
import torch
from train3 import separate

# isort: split
from common import sha
from increment import Weights
from models import Net
from targets import WIDTH, supervision


def labels():
    # Both requests omit a numeric cutoff. One is executable and the other isn't.
    good = {
        "text": "내 기록에서 시간 합계를 알려 줘",
        "target": ["시간", False, "sum", "none", 0],
    }
    bad = {"text": "내 기록에서 시간 중앙값을 알려 줘", "target": None}
    y = [torch.from_numpy(supervision(r, 80, 56000)) for r in (good, bad)]
    separate(SimpleNamespace(rows=[good, bad], y=y))
    assert y[0][-1, 3:].tolist() == [0, 0, 1]
    assert y[1][-1, 2:].tolist() == [3, -1, -1, 0]


@torch.no_grad()
def compare(folder, kind):
    torch.manual_seed(384)
    net = Net(kind, np.zeros(512, np.float32), np.ones(512, np.float32)).eval()
    size = sum(p.numel() for p in net.parameters())
    assert 50000 <= size <= 300000
    path = folder / "weights.npz"
    np.savez(path, **{k: v.numpy() for k, v in net.state_dict().items()})
    (folder / "history.json").write_text(
        json.dumps({"type": kind, "sha256": sha(path.read_bytes())})
    )
    model = Weights(folder)
    x = torch.randn(1, 376, 512)
    x[:, 72:88] *= 80
    x[:, 240:] = 0
    ref = net(x)[0]
    different = x.clone()
    different[:, 168:] *= -2
    torch.testing.assert_close(net(different)[0, :21], ref[:21], atol=1e-5, rtol=1e-5)
    gap = 0.0
    words = None
    for step in [8, 16, 40, 376]:
        state = model.stream()
        assert state.advance(np.zeros((0, 512))) is None
        for t in range(0, x.shape[1], step):
            n = min(x.shape[1], t + step)
            value = state.advance(x[0, t:n].numpy())
            assert np.isfinite(value).all()
            diff = float(np.abs(value - ref[n // 8 - 1].numpy()).max())
            gap = max(gap, diff)
            assert gap < 1e-4
            memory = sum(
                a.size for a in vars(state).values() if isinstance(a, np.ndarray)
            )
            if words is None:
                words = memory
            assert words == memory
    print(kind, size, "max difference", gap, "state floats", words)
    if kind == "channels":
        assert words == 3 * WIDTH + ref.shape[-1]


if __name__ == "__main__":
    torch.set_num_threads(1)
    labels()
    with tempfile.TemporaryDirectory() as d:
        for name in ("pool", "slots", "causal", "gru", "channels"):
            compare(Path(d), name)
