"""Recover immutable CPU score tensors for an audit, without decoding a new app.

Run after the first-attempt archives exist. Every byte of the reconstructed
payload must match the original inference digest. Only PyTorch is needed.
"""

import argparse
import gzip
import json
from pathlib import Path

import infer as m
import study as s


def recover(folder, name):
    s.verify_lock()
    original = json.loads(
        gzip.decompress((folder / "predictions" / (name + ".json.gz")).read_bytes())
    )
    assert original["lock"] == s.digest(s.HERE / "lock.json")
    assert name == original["model"]
    weights, digest = m.select(name, folder / "weights" / (name + ".json.gz"))
    assert digest == original["weights"]
    net = m.restore(name, weights)
    payload = {
        "ops": m.base.OPS,
        "units": m.base.UNITS,
        "scopes": m.base.SCOPES,
        "cases": [m.reference(net, row["text"]) for row in s.read(s.TASKS)],
    }
    raw = json.dumps(
        payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")
    ).encode()
    if s.raw_sha(raw) != original["logits"]:
        raise ValueError(
            "Logits differ from the original. Check PyTorch, architecture and thread count."
        )
    return raw


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--folder", type=Path, default=s.HERE)
    p.add_argument("--output", type=Path, required=True)
    p.add_argument("models", choices=s.MODELS, nargs="+")
    a = p.parse_args()
    if not __debug__:
        p.error("Enable assertions")
    m.torch.set_num_threads(1)
    a.output.mkdir(parents=True, exist_ok=True)
    for name in a.models:
        dest = a.output / (name + ".json.gz")
        if dest.exists():
            raise FileExistsError(dest)
        payload = recover(a.folder, name)
        with dest.open("xb") as stream:
            stream.write(gzip.compress(payload, compresslevel=6, mtime=0))
        print(
            name,
            len(payload),
            "bytes of CPU scores verified,",
            dest.stat().st_size,
            "compressed",
        )
