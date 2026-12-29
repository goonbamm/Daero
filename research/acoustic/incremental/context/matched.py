"""Train the ASR control on the same utterances, then score a perturbed copy of dev."""

import argparse
import json
from pathlib import Path

import numpy as np
from splits import rows

# isort: split
from common import read, save
from lexical import Reader
from zipstream import ZipStream


def run(a):
    from fit_text import train_text

    train, dev = rows()
    model = ZipStream(a.zipformer, decode=True)
    known = {x["id"]: x for x in read(a.reuse)} if a.reuse else {}
    a.out = a.work / "round3/lexical"
    a.out.mkdir(parents=True, exist_ok=True)
    a.input = a.out / "decoded.jsonl"

    def decode(r, cache, shift=False):
        name = r["id"]
        with np.load(cache / (name + ".npz"), allow_pickle=False) as f:
            digest = str(f["hash" if shift else "sha256"])
            if not shift and name in known:
                assert known[name]["hash"] == digest
                return known[name]
            x, n = f["x"], int(f["before"])
        decoder = model.decoder()
        text = [decoder.accept(x[i : i + 8]) for i in range(0, n, 8)]
        text.append(decoder.accept(x[n:]))
        return {"id": name, "hash": digest, "text": text}

    data = []
    for i, row in enumerate(train + dev):
        root = a.old if row["id"].startswith(("train", "more")) else a.work
        data.append(decode(row, root / "cache"))
        if (i + 1) % 512 == 0:
            print("decoded", i + 1, flush=True)
    assert len({x["hash"] for x in data}) == len(data)
    save(data, a.input)
    train_text(a, dataset=(train, dev))
    reader = Reader(a.out)
    shifted = {}
    for row in dev:
        texts = decode(row, a.work / "jitter", True)["text"]
        shifted[row["id"]] = np.stack([reader.logits(t) for t in texts])
    np.savez(a.out / "shifted.npz", **shifted)
    card = json.loads((a.out / "history.json").read_text())
    print("vocabulary", card["vocab"], "parameters", card["parameters"])


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for k in ("old", "work", "zipformer"):
        p.add_argument(k, type=Path)
    p.add_argument(
        "--reuse",
        type=Path,
        help="Optional decoded.jsonl from the prior run with the exact same decoder and PCM",
    )
    run(p.parse_args())
