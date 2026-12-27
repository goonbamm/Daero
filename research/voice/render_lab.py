"""Create temporary synthetic WAV test signals for the live browser experiment."""
import argparse
import json
import wave
from pathlib import Path

import onnxruntime as ort
from supertonic import TTS

from run import HERE, RATE, VOICES, synthesize


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--validation", action="store_true")
    args = parser.parse_args()
    ort.disable_telemetry_events()
    args.output.mkdir(parents=True, exist_ok=True)
    voices = ("F2", "M2") if args.validation else VOICES
    file = "validation-prompts.jsonl" if args.validation else "prompts.jsonl"
    prompts = [json.loads(line) for line in (HERE / file).read_text(encoding="utf8").splitlines()]
    if args.validation:
        lab = [{"id": p["id"] + "-" + v} for p in prompts for v in voices]
    else:
        source = (HERE.parent.parent / "public" / "traces.js").read_text(encoding="utf8")
        lab = json.loads(source.split("export default ", 1)[1])
    tts = TTS(model="supertonic-2", model_dir=args.models / "supertonic-2",
              auto_download=False, intra_op_num_threads=2)
    for entry in lab:
        prompt_id, voice = entry["id"].rsplit("-", 1)
        n = next(i for i, p in enumerate(prompts) if p["id"] == prompt_id)
        seed = 2026 + n * len(voices) + voices.index(voice)
        pcm = synthesize(tts, prompts[n], tts.get_voice_style(voice), seed)
        path = args.output / (entry["id"] + ".wav")
        with wave.open(str(path), "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(RATE)
            wav.writeframes(pcm.tobytes())
        print(entry["id"], round(len(pcm) * 1000 / RATE), "ms", flush=True)


if __name__ == "__main__":
    main()
