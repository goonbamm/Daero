"""Build deterministic local PCM fixtures. No remote services or microphone input."""

import argparse
import subprocess
import time
import wave
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from corpus import read


def init(path):
    global tts
    import onnxruntime as ort

    ort.disable_telemetry_events()
    from supertonic import TTS

    tts = TTS(
        model=path.name, model_dir=path, auto_download=False, intra_op_num_threads=1
    )


def synth(task):
    r, folder = task
    path = folder / (r["id"] + ".wav")
    if path.exists():
        return
    style = tts.get_voice_style(r["voice"])
    np.random.seed(r["seed"])
    y, _ = tts.synthesize(
        text=r["text"], lang="ko", voice_style=style, total_steps=3, speed=1.05
    )
    pcm = subprocess.run(
        [
            "ffmpeg",
            "-nostdin",
            "-v",
            "error",
            "-f",
            "f32le",
            "-ar",
            str(tts.sample_rate),
            "-ac",
            "1",
            "-i",
            "-",
            "-ar",
            "16000",
            "-ac",
            "1",
            "-f",
            "s16le",
            "-",
        ],
        input=y.astype("<f4").tobytes(),
        stdout=subprocess.PIPE,
        check=True,
    ).stdout
    end = (
        int(
            np.flatnonzero(
                np.abs(np.frombuffer(pcm, dtype="<i2").astype(np.int32)) >= 164
            )[-1]
        )
        + 1
    )
    with wave.open(str(path.with_suffix(".part")), "wb") as audio:
        audio.setparams((1, 2, 16000, 0, "NONE", ""))
        audio.writeframes(pcm[: 2 * end])
    path.with_suffix(".part").rename(path)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("tts", type=Path)
    p.add_argument("folder", type=Path)
    p.add_argument("goals", nargs="+", type=Path)
    p.add_argument("--jobs", type=int, default=1, choices=[1, 2])
    args = p.parse_args()
    args.folder.mkdir(parents=True, exist_ok=True)
    rows = [r for file in args.goals for r in read(file)]
    assert len({r["id"] for r in rows}) == len(rows)
    start = time.perf_counter()
    with ProcessPoolExecutor(
        max_workers=args.jobs, initializer=init, initargs=(args.tts,)
    ) as pool:
        for i, _ in enumerate(pool.map(synth, [(r, args.folder) for r in rows]), 1):
            if i == 1 or i % 20 == 0 or i == len(rows):
                print(i, len(rows), round(time.perf_counter() - start, 2), flush=True)
