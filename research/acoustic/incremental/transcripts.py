"""Optional transcript diagnostic. Cache greedy tokens on fitting and development data only."""

import argparse
import json
import time
from pathlib import Path

import numpy as np
from common import DATA, kept, read, verify
from zipstream import ZipStream


def collect(a):
    rows = (
        kept()
        + read(DATA / "grow.jsonl")
        + read(DATA / "contrast.jsonl")
        + read(DATA / "extension.jsonl")
    )
    verify(rows, True)
    rows += read(DATA / "dev.jsonl")
    verify(rows)
    seen = {r["id"]: r["hash"] for r in read(a.out)} if a.out.exists() else {}
    assert set(seen) <= {r["id"] for r in rows}
    model = ZipStream(a.model, decode=True)
    clock = time.process_time()
    n = 0
    with a.out.open("a", encoding="utf8") as f:
        for row in rows:
            key = row["id"]
            if key in seen:
                continue
            root = a.old if key.startswith(("train", "more")) else a.folder
            path = root / "cache" / (key + ".npz")
            if not path.exists() and a.partial:
                continue
            with np.load(path, allow_pickle=False) as data:
                before = int(data["before"])
                x = data["x"]
                digest = str(data["sha256"])
            state = model.decoder()
            t = [state.accept(x[i : i + 8]) for i in range(0, before, 8)]
            t.append(state.accept(x[before:]))
            n += 1
            print(
                json.dumps({"id": key, "hash": digest, "text": t}, ensure_ascii=False),
                file=f,
            )
            if n % 100 == 0:
                f.flush()
                print(
                    n, len(seen) + n, round(time.process_time() - clock, 2), flush=True
                )
    print("collected", n, "total", len(seen) + n, "of", len(rows), flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for field in ("model", "old", "folder", "out"):
        p.add_argument(field, type=Path)
    p.add_argument(
        "--partial",
        action="store_true",
        help="Process currently available features, resume with a complete run",
    )
    collect(p.parse_args())
