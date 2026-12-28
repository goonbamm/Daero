"""Export a validated 228K checkpoint to a new file for the real JS network."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from evaluate import base, load_run, torch


def export(folder, target):
    torch.set_num_threads(1)
    net, meta = load_run(folder, True)
    if meta["size"] != "228k":
        raise ValueError("Browser engine requires the original 32-wide model")
    with TemporaryDirectory() as d:
        p = Path(d) / "export.js"
        base.export(net, p, meta["steps"])
        data = p.read_bytes()
        with target.open("xb") as f:
            f.write(data)
    return {**meta, "file": target.name, "bytes": len(data)}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("target", type=Path)
    args = p.parse_args()
    print(json.dumps(export(args.folder, args.target)))
