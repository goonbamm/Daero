"""One small public development cohort. Local models only, no recordings as input."""

import argparse
from hashlib import sha256
from importlib.metadata import version
import json
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "flow" / "voice"))
import capture  # noqa: E402


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("models", type=Path, help="Existing local model directory")
    parser.add_argument("out", type=Path, help="New directory for WAVs and traces")
    args = parser.parse_args()
    raw = (HERE / "development.json").read_bytes()
    goals = json.loads(raw)
    if len(goals) != 8 or len({g["id"] for g in goals}) != len(goals):
        raise ValueError("Expected eight different development IDs")
    tts_dir = args.models / "supertonic-2"
    asr_dir = args.models / capture.STT["ko"]
    if not (tts_dir.is_dir() and asr_dir.is_dir()):
        raise FileNotFoundError("Both model directories are required")
    info = {
        "synthetic": True,
        "cohort": "development",
        "count": len(goals),
        "goals": sha256(raw).hexdigest(),
        "capture": sha256(Path(capture.__file__).read_bytes()).hexdigest(),
        "steps": 3,
        "speed": 1.05,
        "jobs": 1,
        "sampleRate": capture.RATE,
        "block": capture.BLOCK,
        "tail": capture.TAIL,
        "models": {p.name: capture.fingerprint(p) for p in (tts_dir, asr_dir)},
        "packages": {
            p: version(p) for p in ("numpy", "supertonic", "onnxruntime", "vosk")
        },
    }
    args.out.mkdir(parents=True, exist_ok=False)
    capture.setup(tts_dir, asr_dir)
    with (args.out / "traces.jsonl").open("x", encoding="utf-8") as out:

        def emit(row):
            line = json.dumps(row, ensure_ascii=False, separators=(",", ":"))
            print(line, file=out, flush=True)

        emit(info)
        for i, g in enumerate(goals):
            result = capture.capture((i, g["id"], g["text"], args.out))
            emit(result)
            print(g["id"], result["stop"], file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
