"""Cross-check int8 predictions with the unmodified JS predictor and VM."""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path

from evaluate import FLOW, load_run, replay, torch
from export_cpu import export
from paired import checked


def check(folder, out):
    if out.exists():
        raise FileExistsError(out)
    out.mkdir(parents=True)
    params = export(folder, out / "candidate.js")
    result = json.loads(
        subprocess.check_output(
            ["node", str(FLOW / "compare.mjs"), str(out), "candidate"]
        )
    )["candidate"]
    report = json.loads((folder / "report.json").read_bytes())
    assert (
        hashlib.sha256((out / "candidate.js").read_bytes()).hexdigest()
        == result["hash"]
    )
    for fp32 in (False, True):
        net, meta = load_run(folder, fp32)
        ev = replay(net, meta["steps"])
        if not fp32:
            for k in ("summary", "pairs", "rows"):
                if ev[k] != result[k]:
                    raise ValueError(f"JavaScript replay differs for {k}")
            ev["browser_weights_sha256"] = result["hash"]
        ev.update(
            model=meta,
            weights="fp32" if fp32 else "int8-dequantized",
            inference="CPU PyTorch"
            if fp32
            else "CPU PyTorch, checked against JavaScript",
            split="public development",
            denominators={"semantic": 32, "replay": 32, "contrast": 8, "paired": 4},
            contrast_texts=[
                r["text"] for r in json.loads((FLOW / "contrast.json").read_bytes())
            ],
        )
        checked(ev)
        name = "float" if fp32 else "int8"
        (out / (name + ".json")).write_text(
            json.dumps(ev, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
        )
        print(folder.name, name, ev["summary"])
    (out / "report.json").write_text(
        json.dumps(report, indent=2, allow_nan=False) + "\n"
    )
    print("verified bytes", params["bytes"])


if __name__ == "__main__":
    torch.set_num_threads(1)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    check(args.folder, args.output)
