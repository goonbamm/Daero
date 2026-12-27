"""Optional, separate Korean check for coupled values and short replies."""
import argparse
import json
from pathlib import Path
import sys
import wave

import numpy as np
from faster_whisper import WhisperModel

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "voice"))
from run import TTS, STT, synthesize, recognize, ort, vosk

PHRASES = (
    "오르기 버튼을 누르면 씨앗과 줄기가 일과 일 다음 이와 이 다음 삼과 삼 다음 사와 사 다음 오와 오로 바뀌어",
    "이와 일",
    "일과 이",
    "도약 버튼을 누르면 가로와 세로가 이와 삼 다음 삼과 오 다음 오와 팔 다음 팔과 십삼 다음 십삼과 이십일로 바뀌어",
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--refine", type=Path, required=True)
    parser.add_argument("--audio", type=Path, required=True)
    args = parser.parse_args()
    args.audio.mkdir(parents=True, exist_ok=True)
    ort.disable_telemetry_events()
    vosk.SetLogLevel(-1)
    tts = TTS(model="supertonic-2", model_dir=args.models / "supertonic-2",
              auto_download=False, intra_op_num_threads=1)
    first = vosk.Model(str(args.models / STT["ko"]))
    model = WhisperModel(str(args.refine), device="cpu", cpu_threads=2,
                         compute_type="int8", local_files_only=True)
    for j, voice in enumerate(["F2", "M2"]):
        for i, text in enumerate(PHRASES):
            uid = f"demo{i}-{voice}"
            pcm = synthesize(tts, {"text": text, "lang": "ko"},
                             tts.get_voice_style(voice), 8912 + 2 * i + j)
            events, _ = recognize(first, pcm)
            samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
            parts, _ = model.transcribe(samples, language="ko", beam_size=1,
                                        temperature=0, condition_on_previous_text=False)
            full = " ".join(p.text.strip() for p in parts).strip()
            print(json.dumps({"synthetic": True, "id": uid, "text": text,
                              "vosk": events[-1][1], "whisper": full,
                              "durationMs": round(len(pcm) / 16)},
                             ensure_ascii=False, separators=(",", ":")), flush=True)
            with wave.open(str(args.audio / (uid + ".wav")), "wb") as f:
                f.setparams((1, 2, 16000, 0, "NONE", ""))
                f.writeframes(pcm.tobytes())


if __name__ == "__main__":
    main()
