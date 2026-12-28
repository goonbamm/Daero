"""Pack and use Daero's width study. No network or model service.

Use --model 228k --ask '...' for one raw Daero program. The public and
wording baselines use the same PyTorch inference and JS decoding path.
"""

import argparse
import base64
import gzip
import json
import math
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import study as s

# Import after study so its checks can be run without torch.
from evaluate import base, load_run, reference, torch, trainer  # isort: skip


def select(name, path=None):
    if name == "published":
        buf = (s.ROOT / "public/flow-weights.js").read_bytes()
        assert (
            s.raw_sha(buf)
            == s.read(s.SCALE / "cpu/original.json")["model"]["published_sha256"]
        )
    elif name in ("natural403", "228k"):
        key = "tune-natural-403" if name == "natural403" else "228k-300000-403"
        with ZipFile(s.SCALE / "cpu/weights.zip") as archive:
            buf = archive.read(f"js-{key}/candidate.js")
        assert (
            s.raw_sha(buf)
            == s.read(s.SCALE / "cpu" / key / "int8.json")["browser_weights_sha256"]
        )
    else:
        f = path or s.HERE / "weights" / (name + ".json.gz")
        with gzip.open(f, "rb") as z:
            buf = z.read(16_000_001)
        assert len(buf) <= 16_000_000
        return json.loads(buf), s.raw_sha(buf)
    return json.loads(buf.removeprefix(b"export default ")), s.raw_sha(buf)


def restore(name, payload):
    size = name if name in s.ARMS else "228k"
    net = trainer.Flow(size)
    assert trainer.PROFILES[size] == s.ARMS[size]
    assert payload["step"] == ({"natural403": 384, "published": 576}.get(name, 4688))
    for k in ("ops", "units", "scopes"):
        assert payload[k] == getattr(base, k.upper())
    weights = payload["weights"]
    assert weights.keys() == net.state_dict().keys()
    with torch.no_grad():
        for key, param in net.named_parameters():
            shape, scale, raw = weights[key]
            assert shape == list(param.shape) and 0 < scale < math.inf
            binary = bytearray(base64.b64decode(raw, validate=True))
            assert len(binary) == param.numel()
            values = (
                torch.frombuffer(binary, dtype=torch.int8).view(shape).float() * scale
            )
            assert torch.isfinite(values).all()
            param.copy_(values)
    return net.eval()


def pack(name, folder, dest):
    """Store just JSON data, no Python pickle, code, absolute paths or clock."""
    assert name in ("2m", "10m") and not dest.exists()
    source = s.audit_report(name, s.read(folder / "report.json"))
    assert s.digest(folder / "model.pt") == source
    net, meta = load_run(folder, True)
    with TemporaryDirectory() as tmp:
        path = Path(tmp, "int8.js")
        base.export(net, path, meta["steps"])
        data = path.read_bytes().removeprefix(b"export default ")
    assert len(data) < 16_000_000
    decoded = restore(name, json.loads(data))
    ref, _ = load_run(folder, False)
    for key, w in ref.state_dict().items():
        assert torch.equal(w, decoded.state_dict()[key]), key
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("xb") as f:
        f.write(gzip.compress(data, compresslevel=6, mtime=0))
    return {
        "model": name,
        "checkpoint": source,
        "json": s.raw_sha(data),
        "gzip": s.digest(dest),
        "bytes": dest.stat().st_size,
    }


def predict(net, texts, single):
    if any(not 1 <= len(base.tokens(t)) <= 48 for t in texts):
        raise ValueError("Only 1–48 tokens per request")
    payload = {
        "ops": base.OPS,
        "units": base.UNITS,
        "scopes": base.SCOPES,
        "cases": [reference(net, text) for text in texts],
    }
    buf = json.dumps(
        payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")
    ).encode()
    response = subprocess.run(
        [
            "node",
            "--import",
            (s.SCALE / "replay.mjs").as_uri(),
            s.HERE / "score.mjs",
            "--ask" if single else "--score",
        ],
        input=buf,
        stdout=subprocess.PIPE,
        check=True,
    )
    return json.loads(response.stdout), s.raw_sha(buf)


def infer(args):
    lock = s.verify_lock() if args.ask is None else None
    if args.output and args.output.exists():
        raise FileExistsError(args.output)
    payload, digest = select(args.model, args.weights)
    net = restore(args.model, payload)
    if args.ask is not None:
        result, _ = predict(net, [args.ask], True)
        print(result["source"] if result else "No direct prediction.")
        return
    texts = [r["text"] for r in s.read(s.TASKS)]
    result, logits = predict(net, texts, False)
    report = {
        "lock": lock,
        "model": args.model,
        "weights": digest,
        "logits": logits,
        "parameters": sum(p.numel() for p in net.parameters()),
        **result,
    }
    data = json.dumps(
        report, ensure_ascii=False, allow_nan=False, separators=(",", ":")
    ).encode()
    with args.output.open("xb") as f:
        f.write(gzip.compress(data, compresslevel=6, mtime=0))
    print(
        json.dumps(
            {
                "model": args.model,
                "counts": result["counts"],
                "rows": len(result["rows"]),
            }
        )
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--model", required=True, choices=s.MODELS)
    p.add_argument("--weights", type=Path)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument(
        "--pack",
        type=Path,
        help="Path to a trained 2M or 10M run. Set --weights to a new gzip path.",
    )
    mode.add_argument("--ask")
    mode.add_argument(
        "--output", type=Path, help="New .json.gz for the full set of predictions"
    )
    a = p.parse_args()
    torch.set_num_threads(1)
    if not __debug__:
        p.error("Enable assertions")
    if a.weights and a.model not in ("2m", "10m"):
        p.error("For 228K models use existing archived weights")
    if a.pack:
        if not a.weights:
            p.error("--pack requires a location via --weights")
        print(json.dumps(pack(a.model, a.pack, a.weights), indent=2))
    else:
        if a.output and a.output.suffix != ".gz":
            p.error("Use a .json.gz output")
        infer(a)
