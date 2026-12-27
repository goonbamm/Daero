"""Compare decoding full synthetic utterances locally, without hints or prompts."""
import argparse
import json
from pathlib import Path
import time
import wave

import numpy as np

HERE = Path(__file__).resolve().parent


def listen(directory, audio, size, threads):
    from faster_whisper import WhisperModel
    start = time.monotonic()
    model = WhisperModel(str(directory / size), device="cpu", cpu_threads=threads,
                         compute_type="int8", local_files_only=True)
    load = round((time.monotonic() - start) * 1000)
    for row in (HERE / "speech.jsonl").read_text().splitlines():
        prompt = json.loads(row)
        for voice in ("F2", "M2"):
            uid = prompt["id"] + "-" + voice
            with wave.open(str(audio / (uid + ".wav")), "rb") as f:
                assert (f.getnchannels(), f.getsampwidth(), f.getframerate()) == (1, 2, 16000)
                data = f.readframes(f.getnframes())
            samples = np.frombuffer(data, dtype="<i2").astype(np.float32) / 32768
            start = time.monotonic()
            parts, _ = model.transcribe(samples, language=prompt["lang"], beam_size=1,
                                        temperature=0, condition_on_previous_text=False)
            text = " ".join(part.text.strip() for part in parts).strip()
            ms = round((time.monotonic() - start) * 1000, 1)
            print(json.dumps({"id": uid, "case": prompt["id"], "synthetic": True, "model": size,
                              "loadMs": load, "threads": threads, "decodeMs": ms, "text": text},
                             ensure_ascii=False), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, required=True)
    parser.add_argument("--audio", type=Path, required=True)
    parser.add_argument("--size", nargs="+", default=["faster-whisper-base", "faster-whisper-small"])
    parser.add_argument("--threads", type=int, default=2)
    args = parser.parse_args()
    for name in args.size:
        listen(args.models, args.audio, name, args.threads)
