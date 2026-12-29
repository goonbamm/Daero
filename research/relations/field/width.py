"""Score-free CPU reference for the two archived 300K-trained Flow models."""

import argparse
import json
import subprocess
import sys
from hashlib import sha256
from pathlib import Path

SCALE = Path(__file__).resolve().parents[2] / "scale"
sys.path.insert(0, str(SCALE / "width"))

import infer  # isort: skip


def predict(net, text):
    if not 1 <= len(infer.base.tokens(text)) <= 48:
        return {"source": None, "status": "length"}
    try:
        result, logits = infer.predict(net, [text], True)
    except (ValueError, RuntimeError, OSError, subprocess.SubprocessError) as e:
        # An unexpected failure stays in the denominator with no second try.
        return {"source": None, "status": "error", "type": type(e).__name__}
    return {
        "source": result["source"] if result else None,
        "status": "program" if result else "declined",
        "logits": logits,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("requests", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if args.output.exists():
        raise FileExistsError(args.output)
    infer.torch.set_num_threads(1)
    infer.torch.set_num_interop_threads(1)
    infer.torch.use_deterministic_algorithms(True)
    data = args.requests.read_bytes()
    tasks = json.loads(data)
    assert tasks and all(set(t) == {"id", "text"} for t in tasks)
    answers = [{"id": r["id"]} for r in tasks]
    models = {}
    for name, label in [("228k", "flow228"), ("2m", "flow2m")]:
        payload, digest = infer.select(name)
        if name == "2m":
            assert (
                digest
                == json.loads((SCALE / "width/2m/packed.json").read_bytes())["json"]
            )
        net = infer.restore(name, payload)
        models[label] = {
            "parameters": sum(p.numel() for p in net.parameters()),
            "weights": digest,
            "step": payload["step"],
        }
        for task, row in zip(tasks, answers, strict=True):
            row[label] = predict(net, task["text"])
    output = {
        "inputHash": sha256(data).hexdigest(),
        "torch": str(infer.torch.__version__),
        "models": models,
        "rows": answers,
    }
    raw = (
        json.dumps(output, indent=2, ensure_ascii=False, allow_nan=False) + "\n"
    ).encode()
    with args.output.open("xb") as f:
        f.write(raw)
    print(sha256(raw).hexdigest())


if __name__ == "__main__":
    main()
