"""Replay the 40 public development prompts. Requires PyTorch and Node >=22.15.

python research/scale/evaluate.py --baseline
python research/scale/evaluate.py --run /path/to/daero
python research/scale/evaluate.py --run /path/to/daero --fp32

Standard output is one JSON report. The default rounds weights to int8 and
dequantizes for CPU inference, as in Flow's reference parity check. No timing
or browser compatibility is inferred from this offline evaluation.
"""

import argparse
import hashlib
import io
import json
import subprocess
import tempfile
from pathlib import Path

import train_scale as trainer
from train_scale import base, torch

from parity import reference  # isort: skip

HERE = Path(__file__).resolve().parent
FLOW = HERE.parent / "flow"


def load_run(folder, fp32):
    report = json.loads((folder / "report.json").read_bytes())
    if report["mode"] != "train":
        raise ValueError("Expected a completed training run")
    size = report["size"]
    actual = report["width"], report["heads"], report["parameters"]
    if actual != trainer.PROFILES[size]:
        raise ValueError("Inconsistent model profile")
    raw = (folder / "model.pt").read_bytes()
    if hashlib.sha256(raw).hexdigest() != report["checkpoint_sha256"]:
        raise ValueError("Checkpoint SHA-256 mismatch")
    payload = torch.load(io.BytesIO(raw), map_location="cpu", weights_only=True)
    for key in ("size", "steps", "seed", "files"):
        if payload[key] != report[key]:
            raise ValueError(f"Inconsistent checkpoint {key}")
    for key in ("ops", "scopes", "units"):
        if payload[key] != getattr(base, key.upper()):
            raise ValueError(f"Inconsistent vocabulary for {key}")
    net = trainer.Flow(size)
    net.load_state_dict(payload["state_dict"], strict=True)
    with torch.no_grad():
        for value in net.parameters():
            if not torch.isfinite(value).all():
                raise ValueError("Nonfinite parameter")
            if not fp32:
                # Match wiring/train.py export() followed by load().
                scale = max(value.abs().max().item() / 127, 1e-10)
                value.copy_(
                    (value / scale).round().clamp(-127, 127).to(torch.int8).float()
                    * scale
                )
    fields = (
        "size",
        "parameters",
        "steps",
        "seed",
        "rows",
        "rows_seen",
        "files",
        "checkpoint_sha256",
    )
    return net.eval(), {key: report[key] for key in fields}


def replay(net, steps):
    texts = [
        r["text"]
        for key in ("reading", "contrast")
        for r in json.loads((FLOW / f"{key}.json").read_bytes())
    ]
    if len(texts) != 40 or len(set(texts)) != 40:
        raise ValueError("Expected 40 distinct development prompts")
    scores = {
        "ops": base.OPS,
        "scopes": base.SCOPES,
        "units": base.UNITS,
        "step": steps,
        "cases": [reference(net, text) for text in texts],
    }
    with tempfile.TemporaryDirectory() as tmp:
        # compare.mjs reads this as JSON data. It never imports the file.
        Path(tmp, "scale.js").write_text(json.dumps(scores, allow_nan=False))
        proc = subprocess.run(
            [
                "node",
                "--import",
                (HERE / "replay.mjs").as_uri(),
                str(FLOW / "compare.mjs"),
                tmp,
                "scale",
            ],
            check=True,
            stdout=subprocess.PIPE,
        )
    result = json.loads(proc.stdout)["scale"]
    result["logits_sha256"] = result.pop("hash")
    return result


def main():
    p = argparse.ArgumentParser(description=__doc__)
    source = p.add_mutually_exclusive_group(required=True)
    source.add_argument(
        "--run", type=Path, help="Directory with report.json and model.pt"
    )
    source.add_argument(
        "--baseline", action="store_true", help="Verify archived Flow int8 scores"
    )
    p.add_argument(
        "--fp32", action="store_true", help="Evaluate original float weights"
    )
    args = p.parse_args()
    torch.set_num_threads(1)
    if args.baseline:
        if args.fp32:
            p.error("Published baseline weights are already int8")
        path = HERE.parents[1] / "public" / "flow-weights.js"
        expected = json.loads((FLOW / "tuned.json").read_bytes())["tuned"]
        if trainer.sha256(path) != expected["hash"]:
            raise ValueError("Unexpected baseline weights")
        net = base.load(path)
        meta = {
            "size": "228k",
            "parameters": sum(p.numel() for p in net.parameters()),
            "steps": expected["step"],
            "published_sha256": expected["hash"],
        }
    else:
        net, meta = load_run(args.run, args.fp32)
    result = replay(net, meta["steps"])
    if args.baseline:
        for key in ("summary", "rows", "pairs"):
            if result[key] != expected[key]:
                raise ValueError(f"Published baseline differs for {key}")
    result.update(
        model=meta,
        weights="fp32" if args.fp32 else "int8-dequantized",
        inference="CPU PyTorch",
        split="public development",
        denominators={"semantic": 32, "replay": 32, "contrast": 8, "paired": 4},
    )
    result["contrast_texts"] = [
        r["text"] for r in json.loads((FLOW / "contrast.json").read_bytes())
    ]
    print(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False))


if __name__ == "__main__":
    main()
