# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = [
#     "aiohttp==3.14.5",
#     "kaldi-native-fbank==1.22.3",
#     "numpy==2.5.5",
#     "onnxruntime==1.32.0",
# ]
# ///
"""Start Daero's private streaming voice check on this computer."""

import argparse
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
from http.client import HTTPException
from pathlib import Path
from urllib.request import urlopen

REVISION = "84fd200583460a3adb7f68b8dd6a740359a775ff"
REPO = "k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16"
SOURCE = f"https://huggingface.co/{REPO}/resolve/{REVISION}/"
FILES = {
    "encoder-epoch-99-avg-1.int8.onnx": (
        126968852,
        "8d0b1aa24fbedd4e3948564ab7facd151b8ce9b0c48fc987c541de2de3af5697",
    ),
    "decoder-epoch-99-avg-1.int8.onnx": (
        2844692,
        "68ea197936aabd249f38b53a87c775422bca64428ad4427d0e6e8092593e71fb",
    ),
    "joiner-epoch-99-avg-1.int8.onnx": (
        2581421,
        "128b80a66a1f718488af8560f9d15895109b99ff3e573f0a0130e03774ef1ced",
    ),
    "tokens.txt": (
        60246,
        "016bdf0965029263b7ad01b742366ee542ef0bef38261510e8176ff6f2e9e668",
    ),
}


def cache_dir():
    cache = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
    return cache / "daero" / ("zip-stream-" + REVISION)


def validate(path, filename):
    size, digest = FILES[filename]
    if path.is_file() and path.stat().st_size == size:
        with path.open("rb") as f:
            if hashlib.file_digest(f, "sha256").hexdigest() == digest:
                return
    raise ValueError(
        f"Size or SHA-256 mismatch for {filename}. No file replaced. "
        "Use --model-dir with an empty folder for a fresh download."
    )


def download(target):
    """Publish a complete, verified file once, even with concurrent starts."""
    name = target.name
    print(f"Downloading {name} from huggingface.co ...", flush=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as tmp:
        partial = Path(tmp) / "download"
        try:
            with (
                partial.open("xb") as out,
                urlopen(SOURCE + name, timeout=60) as response,
            ):
                if not response.geturl().startswith("https://"):
                    raise ValueError("Expected a secure model download")
                remaining = FILES[name][0]
                while chunk := response.read(1024 * 1024):
                    remaining -= len(chunk)
                    if remaining < 0:
                        raise ValueError(f"Unexpected size for {name}")
                    out.write(chunk)
        except (OSError, HTTPException) as exc:
            # Redirect URLs may contain expiring authorization parameters.
            raise RuntimeError(
                f"Download failed for {name} ({type(exc).__name__}). "
                "Retry or follow research/acoustic/REPRODUCE.md."
            ) from None
        validate(partial, name)
        try:
            os.link(partial, target)
        except FileExistsError:
            validate(target, name)


def prepare(folder, allow_download):
    # Validate every existing file before fetching any missing one.
    for kind in ("encoder", "decoder", "joiner"):
        if any(p.name not in FILES for p in folder.glob(kind + "*.int8.onnx")):
            raise ValueError(
                f"Unexpected {kind} graph. Use a separate model directory."
            )
    missing = []
    for name in FILES:
        path = folder / name
        if path.exists() or path.is_symlink():
            validate(path, name)
        else:
            missing.append(path)
    if missing and not allow_download:
        raise ValueError("Model files missing. Use --download or supply --model-dir.")
    if missing:
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        for path in missing:
            download(path)


def check_node():
    if shutil.which("node"):
        version = subprocess.check_output(["node", "--version"], text=True, timeout=5)
        if int(version.strip().removeprefix("v").split(".")[0]) >= 22:
            return
    raise RuntimeError("Install Node.js 22 or later and put node on PATH.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--download",
        action="store_true",
        help="Fetch missing Korean Zipformer files from Hugging Face (126.3 MiB in total)",
    )
    parser.add_argument(
        "--model-dir",
        type=Path,
        default=cache_dir(),
        help="Reuse a local Zipformer directory",
    )
    parser.add_argument("--port", type=int, default=8787)
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Check dependencies and file hashes, then exit",
    )
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port must be between 1 and 65535")
    try:
        check_node()
        for var in ("OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "OMP_NUM_THREADS"):
            os.environ[var] = "1"
        from serve import HOST, create_app, web

        folder = args.model_dir.expanduser()
        prepare(folder, args.download)
        print("Verified Korean Zipformer files (SHA-256).", flush=True)
        if args.verify_only:
            return
        base = f"http://{HOST}:{args.port}"
        web.run_app(
            create_app(folder, checkup=True),
            host=HOST,
            port=args.port,
            access_log=None,
            print=lambda _: print(
                f"Compare three methods  {base}/check\n"
                f"Free microphone input  {base}/?mode=staged\n"
                "Open in Chromium on this device. Press Ctrl+C here to stop.",
                flush=True,
            ),
        )
    except (
        OSError,
        RuntimeError,
        ValueError,
        ImportError,
        subprocess.SubprocessError,
    ) as exc:
        sys.exit(str(exc))


if __name__ == "__main__":
    main()
