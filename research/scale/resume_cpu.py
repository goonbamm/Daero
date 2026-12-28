"""Optional CPU training in segments, with a fresh output directory per segment.

This is a separate implementation of the locked training loop in train_scale.
It shares the network, data stream, loss and validation with that trainer. Its
checkpoint includes the optimizer, learning-rate schedule and CPU random state.
Use only local checkpoints you trust. No Kaggle submission or automatic restart.
"""

import argparse
import json
import math
import os
import platform
import sys
import time
from pathlib import Path

# Import the scale packer before train_scale adds the historical Flow
# directory (which has its own pack.py) to sys.path.
import pack
import train_scale as s
from train_scale import torch

VERSION = 1


def identity(a):
    return {
        "version": VERSION,
        "device": "cpu",
        "torch": str(torch.__version__),
        "python": sys.version.split()[0],
        "architecture": platform.machine(),
        "cpu": torch.backends.cpu.get_cpu_capability(),
        "size": a.size,
        "seed": a.seed,
        "steps": a.steps,
        "rows": a.rows,
        "batch_size": a.batch_size,
        "files": {"train": s.sha256(a.train), "valid": s.sha256(a.valid)},
        "sources": {
            name: s.sha256(pack.ROOT / name)
            for name in (*pack.SOURCES, "research/scale/resume_cpu.py")
        },
    }


def atomic(path, value):
    tmp = path.with_suffix(".tmp")
    with tmp.open("xb") as f:
        if path.suffix == ".pt":
            torch.save(value, f)
        else:
            f.write((json.dumps(value, indent=2, allow_nan=False) + "\n").encode())
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(path)
    if hasattr(os, "O_DIRECTORY"):
        fd = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


def save(out, slot, state):
    # Always write the inactive slot first. Only then change the pointer.
    name = f"state-{slot}.pt"
    atomic(out / name, state)
    pointer = {
        "step": state["step"],
        "file": name,
        "sha256": s.sha256(out / name),
    }
    atomic(out / "latest.json", pointer)
    return pointer


def load(folder, spec):
    pointer = json.loads((folder / "latest.json").read_bytes())
    if pointer["file"] not in ("state-0.pt", "state-1.pt"):
        raise ValueError("Unexpected checkpoint slot")
    path = folder / pointer["file"]
    if path.is_symlink() or s.sha256(path) != pointer["sha256"]:
        raise ValueError("Checkpoint SHA-256 mismatch")
    payload = torch.load(path, map_location="cpu", weights_only=True)
    if payload["identity"] != spec:
        raise ValueError("Different data, code, environment, or training settings")
    step = payload["step"]
    if not 1 <= step <= spec["steps"] or step != pointer["step"]:
        raise ValueError("Inconsistent saved step")
    if payload["schedule"]["last_epoch"] != step:
        raise ValueError("Inconsistent optimizer schedule")
    return payload, pointer["sha256"]


def run(a):
    start = time.monotonic()
    torch.set_num_threads(1)
    torch.manual_seed(a.seed)
    torch.use_deterministic_algorithms(True)
    if a.out.exists() or a.out.is_symlink():
        raise FileExistsError(a.out)
    spec = identity(a)
    saved, source = load(a.resume, spec) if a.resume else (None, None)
    previous = saved["step"] if saved else 0
    stop = a.until_step or a.steps
    if stop < previous or (stop == previous and previous != a.steps):
        raise ValueError("The new stop must be after the checkpoint")
    excluded = {s.fingerprint(text) for text, _ in s.read(a.valid)}
    if not excluded:
        raise ValueError("Empty validation set")
    net = s.Flow(a.size)
    opt = torch.optim.AdamW(net.parameters(), lr=0.003)
    lr = torch.optim.lr_scheduler.OneCycleLR(
        opt, 0.004, a.steps, pct_start=0.09, final_div_factor=5
    )
    cls = torch.ones(len(s.base.OPS))
    cls[0] = 0.28
    stream = s.training_batches(a, excluded)
    seen = 0
    loss_sum = torch.zeros(())
    first = None
    training_seconds = elapsed = 0.0
    if saved is not None:
        net.load_state_dict(saved["model"], strict=True)
        opt.load_state_dict(saved["optimizer"])
        lr.load_state_dict(saved["schedule"])
        # The locked stream owns random.Random(seed) and a partially consumed
        # window. Advance batches only, never run an earlier gradient again.
        seen = sum(len(next(stream)) for _ in range(previous))
        if seen != saved["rows_seen"]:
            raise ValueError("Consumed training rows differ")
        torch.set_rng_state(saved["rng"])
        first = saved["first_update"]
        loss_sum = saved["loss_sum"]
        training_seconds = saved["train_seconds"]
        elapsed = saved["elapsed_seconds"]
        del saved
    a.out.mkdir(mode=0o700, parents=True, exist_ok=False)
    initial = net.op.weight.detach().clone()
    slot = 0
    for step in range(previous + 1, stop + 1):
        t = time.monotonic()
        pack = next(stream)
        ids, table, y = s.batch(pack, "cpu")
        opt.zero_grad(set_to_none=True)
        loss = s.objective(net(ids, table), y, cls)
        loss.backward()
        norm = torch.nn.utils.clip_grad_norm_(
            net.parameters(), 1.0, error_if_nonfinite=True
        )
        opt.step()
        lr.step()
        loss_sum += loss.detach() * len(pack)
        seen += len(pack)
        if step == 1:
            delta = (net.op.weight.detach() - initial).abs().max().item()
            if not (
                0 < delta < math.inf and norm.item() > 0 and math.isfinite(loss.item())
            ):
                raise RuntimeError("First update failed")
            first = {
                "loss": loss.item(),
                "gradient_norm": norm.item(),
                "max_abs_delta": delta,
            }
        training_seconds += time.monotonic() - t
        if step % a.every == 0 or step == stop:
            state = {
                "identity": spec,
                "step": step,
                "rows_seen": seen,
                "first_update": first,
                "train_seconds": training_seconds,
                "elapsed_seconds": elapsed + time.monotonic() - start,
                "loss_sum": loss_sum,
                "model": net.state_dict(),
                "optimizer": opt.state_dict(),
                "schedule": lr.state_dict(),
                "rng": torch.get_rng_state(),
            }
            latest = save(a.out, slot, state)
            slot = 1 - slot
            print(
                json.dumps(
                    {"checkpoint": latest, "rows_seen": seen, "loss": loss.item()},
                    allow_nan=False,
                ),
                flush=True,
            )
    if stop < a.steps:
        return None
    # Final state and report use the existing evaluation loader. Intermediate
    # snapshots never carry the completion marker, even during validation.
    validation = s.evaluate(net, a, cls)
    if not all(torch.isfinite(w).all() for w in net.parameters()):
        raise RuntimeError("Nonfinite parameters")
    weights = {
        "state_dict": net.state_dict(),
        "size": a.size,
        "ops": s.base.OPS,
        "scopes": s.base.SCOPES,
        "units": s.base.UNITS,
        "seed": a.seed,
        "steps": a.steps,
        "files": spec["files"],
    }
    atomic(a.out / "model.pt", weights)
    width, heads, n = s.PROFILES[a.size]
    report = {
        **spec,
        "mode": "train",
        "gpu": None,
        "cuda": torch.version.cuda,
        "width": width,
        "heads": heads,
        "parameters": n,
        "validation": validation,
        "train_seconds": training_seconds,
        "rows_seen": seen,
        "mean_loss": loss_sum.item() / seen,
        "first_update": first,
        "checkpoint_sha256": s.sha256(a.out / "model.pt"),
        "peak_cuda_bytes": 0,
        "elapsed_seconds": elapsed + time.monotonic() - start,
        "resumed_step": previous,
        "resume_sha256": source,
    }
    atomic(a.out / "report.json", report)
    print(json.dumps(report, allow_nan=False), flush=True)
    return report


def parse(argv=None):
    p = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    p.add_argument("--out", type=Path, required=True, help="New segment directory")
    p.add_argument("--resume", type=Path, help="Trusted previous segment directory")
    p.add_argument("--size", choices=s.PROFILES, required=True)
    p.add_argument("--train", type=Path, required=True)
    p.add_argument("--valid", type=Path, required=True)
    p.add_argument("--seed", type=int, default=403)
    p.add_argument("--rows", type=int, required=True)
    p.add_argument(
        "--steps", type=int, required=True, help="Entire schedule across segments"
    )
    p.add_argument("--batch-size", type=int, default=64)
    p.add_argument("--every", type=int, default=250, help="Save every N updates")
    p.add_argument(
        "--until-step", type=int, help="End this segment at a specific update"
    )
    p.set_defaults(smoke=False, device="cpu")
    a = p.parse_args(argv)
    if a.train.resolve() == a.valid.resolve() or min(a.rows, a.batch_size, a.every) < 1:
        p.error("Use distinct splits and positive counts")
    if a.steps < 2 or a.until_step is not None and not 1 <= a.until_step <= a.steps:
        p.error("Use at least two steps and a stop inside the schedule")
    return a


if __name__ == "__main__":
    run(parse())
