"""Stage a private Kaggle data directory or standalone GPU script. Never submit."""

import argparse
import gzip
import hashlib
import inspect
import json
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TRAINER = "research/scale/train_scale.py"
SOURCES = (
    TRAINER,
    "research/flow/fit.py",
    "research/flow/data.py",
    "research/wiring/train.py",
    "research/wiring/corpus.py",
    "LICENSE",
)
SPLITS = {"train.jsonl.gz": 300_000, "valid.jsonl.gz": 4096}


def digest(path):
    import hashlib

    if path.is_symlink() or not path.is_file():
        raise ValueError(f"Expected regular file: {path}")
    sha = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            sha.update(chunk)
    return sha.hexdigest()


def data_pins(folder):
    pins = {"manifest.json": digest(folder / "manifest.json")}
    files = json.loads((folder / "manifest.json").read_bytes())["files"]
    for name, count in SPLITS.items():
        pins[name] = digest(folder / name)
        if files[name]["rows"] != count or files[name]["sha256"] != pins[name]:
            raise ValueError(f"Wrong row count or SHA-256 for {name}")
    return pins


def run_bundle(spec, source, root="/kaggle"):
    # This function and digest() are embedded verbatim in the offline GPU job.
    import json
    import subprocess
    import sys
    import tempfile
    from pathlib import Path

    if spec.get("comparison"):
        # Run sequentially on one GPU. Do not leave more jobs queued, and
        # stop on the first failed update, validation or checkpoint.
        for size, rows in (
            ("228k", 32768),
            ("228k", 300000),
            ("2m", 300000),
            ("10m", 300000),
        ):
            label = f"{size}-{rows}"
            child = dict(spec, comparison=False, label=label, args=spec["args"].copy())
            for key, value in [("--size", size), ("--rows", str(rows))]:
                child["args"][child["args"].index(key) + 1] = value
            print("starting", label, flush=True)
            run_bundle(child, source, root)
        return
    args = spec["args"].copy()
    if spec["dataset"]:
        owner, slug = spec["dataset"].split("/")
        base = Path(root) / "input"
        paths = (base / "datasets" / owner / slug, base / slug)
        folder = next((p for p in paths if (p / "manifest.json").is_file()), None)
        if folder is None:
            raise FileNotFoundError(f"Missing dataset: {spec['dataset']}")
        for name, expected in spec["data_sha256"].items():
            # Kaggle normally expands .gz files on ingestion. Validate the
            # actual representation before any weights are initialized.
            path = folder / name
            if name.endswith(".gz") and not path.exists():
                path = path.with_suffix("")
                expected = spec["expanded_sha256"][path.name]
            if digest(path) != expected:
                raise ValueError(f"Unexpected Kaggle dataset bytes: {name}")
            if name.endswith(".gz"):
                args.extend(["--" + name.split(".")[0], str(path)])

    out = Path(root) / "working" / "daero"
    if spec.get("label"):
        out = out / spec["label"]
    with tempfile.TemporaryDirectory() as tmp:
        for name, expected in spec["source_sha256"].items():
            path = Path(tmp) / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(source[name].encode("utf-8"))
            if digest(path) != expected:
                raise ValueError(f"Unexpected source bytes: {name}")
        subprocess.run(
            [sys.executable, spec["trainer"], *args, "--out", str(out)],
            cwd=tmp,
            check=True,
        )
    report = json.loads((out / "report.json").read_bytes())
    if report["device"] != "cuda" or not report["gpu"]:
        raise RuntimeError("Missing CUDA evidence")
    if report["first_update"]["max_abs_delta"] <= 0:
        raise RuntimeError("Expected a nonzero CUDA update")
    if spec["dataset"]:
        if (
            digest(out / "model.pt") != report["checkpoint_sha256"]
            or report["validation"]["rows"] != 4096
        ):
            raise RuntimeError("Checkpoint or validation mismatch")
        if report["mode"] != "train" or report["steps"] != int(
            args[args.index("--steps") + 1]
        ):
            raise RuntimeError("Unexpected number of training steps")
    elif report["mode"] != "smoke" or report["steps"] != 1:
        raise RuntimeError("Expected one smoke update")
    with (out / "bundle.json").open("x") as f:
        json.dump(spec, f, indent=2)


def package_script(args, dataset, pins):
    source = {name: (ROOT / name).read_bytes().decode() for name in SOURCES}
    command = ["--smoke"]
    label = "smoke"
    if dataset:
        command = [
            "--size",
            args.size,
            "--rows",
            str(args.rows),
            "--steps",
            str(args.steps),
            "--batch-size",
            "64",
            "--seed",
            str(args.seed),
        ]
        label = f"{args.size}-{args.rows}-{args.seed}"
    if args.size == "comparison":
        label = f"comparison-{args.seed}"
    expanded = {}
    if dataset:
        for name in SPLITS:
            with gzip.open(args.data / name, "rb") as stream:
                expanded[name[:-3]] = hashlib.file_digest(stream, "sha256").hexdigest()
    spec = {
        "comparison": args.size == "comparison",
        "expanded_sha256": expanded,
        "trainer": TRAINER,
        "args": command,
        "source_sha256": {name: digest(ROOT / name) for name in SOURCES},
        "dataset": dataset,
        "data_sha256": pins,
    }
    script = (
        "# Generated with research/scale/pack.py\n"
        + inspect.getsource(digest)
        + "\n\n"
        + inspect.getsource(run_bundle)
        + f"\n\nrun_bundle(\n    {spec!r},\n    {source!r},\n)\n"
    )
    compile(script, "run.py", "exec")
    suffix = hashlib.sha256(script.encode()).hexdigest()[:12]
    slug = f"daero-{label}-{suffix}"
    metadata = {
        "id": f"{args.owner}/{slug}",
        "title": slug.replace("-", " "),
        "code_file": "run.py",
        "kernel_type": "script",
        "language": "python",
        "is_private": True,
        "enable_gpu": True,
        "enable_tpu": False,
        "enable_internet": False,
        "dataset_sources": [dataset] if dataset else [],
        "competition_sources": [],
        "kernel_sources": [],
        "model_sources": [],
    }
    args.out.mkdir(mode=0o700)
    (args.out / "run.py").write_bytes(script.encode())
    return "kernel-metadata.json", metadata


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("out", type=Path, help="New folder, never a checkout")
    p.add_argument("--owner", required=True, help="Your Kaggle username")
    p.add_argument("--prepare-dataset", action="store_true")
    p.add_argument("--data", type=Path, help="Local verified 300k corpus directory")
    p.add_argument("--dataset", help="Private dataset slug (without owner)")
    p.add_argument("--size", choices=("228k", "2m", "10m", "comparison"))
    p.add_argument("--steps", type=int)
    p.add_argument("--rows", type=int, choices=(32768, 300000), default=300000)
    p.add_argument("--seed", type=int, default=403)
    args = p.parse_args()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", args.owner):
        p.error("Expected a Kaggle username")
    if bool(args.dataset) != bool(args.data):
        p.error("Pass both --data and --dataset")
    if args.dataset and not re.fullmatch(
        r"[a-z0-9][a-z0-9-]{4,48}[a-z0-9]", args.dataset
    ):
        p.error("Expected a 6–50 character dataset slug")
    if args.size == "comparison" and (
        args.rows != 300000 or args.steps not in (20, 4688)
    ):
        p.error(
            "Comparison requires 20 pilot or 4688 training steps with default --rows"
        )
    if args.prepare_dataset and not args.data:
        p.error("--prepare-dataset needs --data and --dataset")
    if args.data and not args.prepare_dataset:
        if not args.size or not args.steps or args.steps < 1 or args.seed < 0:
            p.error("Training requires --size, --steps > 0 and a nonnegative seed")
    elif args.steps is not None or args.size or args.rows != 300000 or args.seed != 403:
        p.error("Training options require a dataset and training mode")

    dataset = f"{args.owner}/{args.dataset}" if args.dataset else None
    pins = data_pins(args.data) if args.data else {}
    if args.prepare_dataset:
        args.out.mkdir(mode=0o700)
        for name, expected in pins.items():
            path = args.out / name
            shutil.copyfile(args.data / name, path)
            if digest(path) != expected:
                raise ValueError(f"Failed to copy {name}")
        filename = "dataset-metadata.json"
        meta = {
            "id": dataset,
            "title": args.dataset.replace("-", " "),
            "licenses": [{"name": "other"}],
            "isPrivate": True,
        }
    else:
        filename, meta = package_script(args, dataset, pins)
    with (args.out / filename).open("x") as f:
        json.dump(meta, f, indent=2)
        f.write("\n")
    print(meta["id"])


if __name__ == "__main__":
    main()
