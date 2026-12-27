"""Generate eight paired synthetic voice trials using the original pipeline."""
import argparse
import json
import sys
from pathlib import Path
import wave

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "voice"))
from run import TTS, STT, RATE, ort, vosk, synthesize, recognize


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--audio", type=Path)
    args = parser.parse_args()
    if args.audio:
        args.audio.mkdir(parents=True, exist_ok=True)
    ort.disable_telemetry_events()
    vosk.SetLogLevel(-1)
    tts = TTS(model="supertonic-2", model_dir=args.models / "supertonic-2",
              auto_download=False, intra_op_num_threads=1)
    prompts = [json.loads(s) for s in (HERE / "speech.jsonl").read_text().splitlines()]
    for lang, name in STT.items():
        recognizer = vosk.Model(str(args.models / name))
        for j, voice in enumerate(["F2", "M2"]):
            for i, prompt in enumerate(prompts):
                if prompt["lang"] != lang:
                    continue
                uid = prompt["id"] + "-" + voice
                pcm = synthesize(tts, prompt, tts.get_voice_style(voice), 8101 + i * 2 + j)
                events, end = recognize(recognizer, pcm)
                if args.audio:
                    with wave.open(str(args.audio / (uid + ".wav")), "wb") as out:
                        out.setparams((1, 2, RATE, 0, "NONE", ""))
                        out.writeframes(pcm.tobytes())
                print(json.dumps({"id": uid, "case": prompt["id"], "synthetic": True,
                                  "speechEnd": round(len(pcm) * 1000 / RATE),
                                  "events": events, "end": end}, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
