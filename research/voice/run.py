"""Reproduce the machine-generated speech experiment. No microphone, audio saved or API key."""
import argparse
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from supertonic import TTS
import vosk

HERE = Path(__file__).resolve().parent
VOICES = ("F1", "M1", "F3")
STT = {"en": "vosk-model-small-en-us-0.15", "ko": "vosk-model-small-ko-0.22"}
RATE = 16000
BLOCK = RATE * 80 // 1000
TAIL = RATE * 1280 // 1000


def synthesize(tts, prompt, style, seed):
    np.random.seed(seed)
    wave, _ = tts.synthesize(
        text=prompt["text"], lang=prompt["lang"], voice_style=style,
        total_steps=6, speed=1.05,
    )
    raw = subprocess.run(
        ["ffmpeg", "-nostdin", "-v", "error", "-f", "f32le", "-ar",
         str(tts.sample_rate), "-ac", "1", "-i", "-", "-ar", str(RATE),
         "-ac", "1", "-f", "s16le", "-"],
        input=wave.astype("<f4").tobytes(), stdout=subprocess.PIPE, check=True,
    ).stdout
    pcm = np.frombuffer(raw, dtype="<i2")
    # A reference for analysis only. Never shown to the recognizer or UI policy.
    end = int(np.flatnonzero(np.abs(pcm.astype(np.int32)) >= 164)[-1]) + 1
    return pcm[:end]


def recognize(model, pcm):
    recognizer = vosk.KaldiRecognizer(model, RATE)
    events = []
    confirmed = []
    previous = ""
    audio = np.pad(pcm, (0, TAIL))

    def hypothesis(suffix):
        return " ".join(s for s in confirmed + [suffix.strip()] if s)

    for start in range(0, len(audio), BLOCK):
        block = audio[start:start + BLOCK]
        elapsed = round((start + len(block)) * 1000 / RATE)
        endpoint = recognizer.AcceptWaveform(block.tobytes())
        if endpoint:
            confirmed.append(json.loads(recognizer.Result())["text"].strip())
            text = hypothesis("")
        else:
            text = hypothesis(json.loads(recognizer.PartialResult())["partial"])
        # A turn ends on the decoder's first endpoint. Never use the reference
        # duration to rescue an early cutoff. Force a flush only at file end.
        if endpoint or start + len(block) >= len(audio):
            if not endpoint:
                text = hypothesis(json.loads(recognizer.FinalResult())["text"])
            events.append([elapsed, text])
            return events, "endpoint" if endpoint else "flush"
        if text != previous:
            events.append([elapsed, text])
            previous = text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--download-tts", action="store_true",
                        help="Download the pinned Supertonic 2 model if missing")
    parser.add_argument('--validation', action='store_true')
    args = parser.parse_args()
    voices = ('F2', 'M2') if args.validation else VOICES
    source = 'validation-prompts.jsonl' if args.validation else 'prompts.jsonl'
    ort.disable_telemetry_events()
    vosk.SetLogLevel(-1)
    tts = TTS(model="supertonic-2", model_dir=args.models / "supertonic-2",
              auto_download=args.download_tts, intra_op_num_threads=2)
    prompts = [json.loads(line) for line in (HERE / source).read_text().splitlines()]
    for lang, name in STT.items():
        model = vosk.Model(str(args.models / name))
        for v, voice in enumerate(voices):
            style = tts.get_voice_style(voice)
            for n, prompt in enumerate(prompts):
                if prompt["lang"] != lang:
                    continue
                seed = 2026 + n * len(voices) + v
                pcm = synthesize(tts, prompt, style, seed)
                events, stop = recognize(model, pcm)
                row = {"id": prompt["id"] + "-" + voice, "prompt": prompt["id"],
                       "synthetic": True, "speechEnd": round(len(pcm) * 1000 / RATE),
                       "stop": stop, "events": events}
                print(json.dumps(row, ensure_ascii=False, separators=(",", ":")), flush=True)
            print(lang, voice, "complete", file=sys.stderr, flush=True)


if __name__ == "__main__":
    main()
