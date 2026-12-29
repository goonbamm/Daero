"""Check streaming ASR against sherpa-onnx using Daero's three public WAVs."""

import argparse
import base64
import hashlib
import io
import json
import sys
import wave
from pathlib import Path

import numpy as np
import sherpa_onnx
from zipstream import BLOCK, RATE, WIDTH, ZipStream

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "examples/voice"))
import zipformer

HASHES = {
    "encoder-epoch-99-avg-1.int8.onnx": "8d0b1aa24fbedd4e3948564ab7facd151b8ce9b0c48fc987c541de2de3af5697",
    "decoder-epoch-99-avg-1.int8.onnx": "68ea197936aabd249f38b53a87c775422bca64428ad4427d0e6e8092593e71fb",
    "joiner-epoch-99-avg-1.int8.onnx": "128b80a66a1f718488af8560f9d15895109b99ff3e573f0a0130e03774ef1ced",
    "tokens.txt": "016bdf0965029263b7ad01b742366ee542ef0bef38261510e8176ff6f2e9e668",
}


def pcm_blocks(clip):
    encoded = clip["wav"].split(",", 1)[1]
    with wave.open(io.BytesIO(base64.b64decode(encoded, validate=True))) as audio:
        if (
            audio.getnchannels() != 1
            or audio.getsampwidth() != 2
            or audio.getframerate() != RATE
        ):
            raise ValueError("Expected mono 16 kHz PCM16")
        while block := audio.readframes(BLOCK):
            yield block.ljust(2 * BLOCK, b"\0")


def check_clip(clip, direct, coupled, official):
    # Start new stream states on the same three shared model instances.
    bare = direct.stream()
    joint = coupled.stream()
    detached = coupled.decoder()
    native = zipformer.Stream(official)
    pcm = list(pcm_blocks(clip))
    total = 0
    for i, block in enumerate([*pcm, None], start=1):
        stop = block is None
        x = bare.finish() if stop else bare.accept(block)
        y = joint.finish() if stop else joint.accept(block)
        if not stop:
            # The first block containing a complete usable 39-frame window
            # plus the reference's right-edge guard is block six.
            assert len(x) == (8 if i >= 6 and (i - 6) % 4 == 0 else 0)
        else:
            assert len(x) in (8, 16)
        assert x.shape == (len(x), WIDTH) and x.dtype == np.float32
        assert np.isfinite(x).all()
        np.testing.assert_array_equal(x, y)
        total += len(x)
        end, reference = native.decode(block)
        assert end == stop, "Unexpected endpoint on a short reference clip"
        assert joint.text == detached.accept(x) == reference, (clip["name"], i)
        assert bare.text == "" and bare.decode_ms == 0
    assert joint.text and joint.decode_ms > 0 and bare.encoder_ms > 0
    for op in [lambda: bare.accept(pcm[0]), bare.finish]:
        try:
            op()
        except RuntimeError:
            continue
        raise AssertionError("Closed stream accepted input")
    return {
        "clip": clip["name"],
        "blocks": len(pcm),
        "updatesIncludingStop": len(pcm) + 1,
        "frames": total,
        "text": joint.text,
    }


def check(directory):
    if not __debug__:
        raise RuntimeError("Run checks without Python optimization")
    for name, expected in HASHES.items():
        with (directory / name).open("rb") as f:
            actual = hashlib.file_digest(f, "sha256").hexdigest()
        assert actual == expected, name
    direct = ZipStream(directory)
    assert not hasattr(direct, "predictor") and not hasattr(direct, "joiner")
    empty = direct.stream()
    for b in [b"", b"\0", bytes(2 * BLOCK - 2), bytes(2 * BLOCK + 2)]:
        try:
            empty.accept(b)
        except ValueError:
            continue
        raise AssertionError("Invalid audio block accepted")
    coupled = ZipStream(directory, decode=True)
    official = zipformer.load(directory)
    data = (ROOT / "public/utterances.js").read_text(encoding="utf-8")
    clips = json.loads(data.split("export default ")[1])
    assert len(clips) == 3
    rows = [check_clip(c, direct, coupled, official) for c in clips]
    assert sum(r["updatesIncludingStop"] for r in rows) == 166
    return {"sherpa-onnx": sherpa_onnx.__version__, "checks": rows}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_dir", type=Path)
    args = parser.parse_args()
    print(json.dumps(check(args.model_dir), indent=2, ensure_ascii=False))
