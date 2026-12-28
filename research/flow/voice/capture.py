"""Synthesize each goal once and freeze one common offline ASR stream per pair."""

import argparse
from concurrent.futures import ProcessPoolExecutor
import subprocess
from hashlib import sha256
from importlib.metadata import version
import json
from pathlib import Path
import sys
from time import perf_counter
import wave

import numpy as np
import onnxruntime as ort
from supertonic import TTS
import vosk

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "voice"))
from run import BLOCK, RATE, STT, TAIL  # noqa: E402


def fingerprint(folder):
    h = sha256()
    for path in sorted(p for p in folder.rglob("*") if p.is_file()):
        h.update(path.relative_to(folder).as_posix().encode() + b"\0")
        h.update(sha256(path.read_bytes()).digest())
    return h.hexdigest()


def recognize(model, raw):
    """First endpoint wins. Simulate a serial decoder with measured per-block cost."""
    decoder = vosk.KaldiRecognizer(model, RATE)
    pcm = raw + bytes(2 * TAIL)
    events = []
    costs = []
    previous = ""
    clock = 0
    for start in range(0, len(pcm), 2 * BLOCK):
        block = pcm[start : start + 2 * BLOCK]
        end = start + len(block)
        arrived = end * 500 / RATE
        tic = perf_counter()
        endpoint = decoder.AcceptWaveform(block)
        final = endpoint or end == len(pcm)
        if final:
            result = decoder.Result() if endpoint else decoder.FinalResult()
            text = json.loads(result)["text"].strip()
        else:
            text = json.loads(decoder.PartialResult())["partial"].strip()
        cost = round((perf_counter() - tic) * 1000, 4)
        costs.append(cost)
        clock = max(clock, arrived) + cost
        if final or previous != text:
            events.append([round(clock, 4), text])
        previous = text
        if final:
            return dict(
                events=events,
                stop="endpoint" if endpoint else "flush",
                processedMs=arrived,
                decodeMs=costs,
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("goals", type=Path)
    parser.add_argument("models", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--jobs", type=int, choices=(1, 2), default=2)
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    raw = args.goals.read_bytes()
    goals = json.loads(raw)
    if args.smoke:
        goals = goals[:1]
    if len(goals) != (1 if args.smoke else 32) or len(
        {str(goal["id"]) for goal in goals}
    ) != len(goals):
        raise ValueError("Expected 32 distinct goals, or use --smoke for the first only")
    args.out.mkdir(parents=True, exist_ok=True)
    tts_dir = args.models / "supertonic-2"
    asr_dir = args.models / STT["ko"]
    meta = {
        "synthetic": True,
        "steps": 3,
        "jobs": args.jobs,
        "smoke": args.smoke,
        "goals": sha256(raw).hexdigest(),
        "count": len(goals),
        "sampleRate": RATE,
        "block": BLOCK,
        "tail": TAIL,
        "models": {p.name: fingerprint(p) for p in (tts_dir, asr_dir)},
        "packages": {
            p: version(p) for p in ("numpy", "supertonic", "onnxruntime", "vosk")
        },
    }
    with (args.out / "traces.jsonl").open("x", encoding="utf-8") as out:

        def emit(row):
            print(json.dumps(row, ensure_ascii=False, separators=(",", ":")), file=out, flush=True)

        emit(meta)
        tasks = [(i, g["id"], g["text"], args.out) for i, g in enumerate(goals)]
        with ProcessPoolExecutor(
            max_workers=args.jobs, initializer=setup, initargs=(tts_dir, asr_dir)
        ) as pool:
            for index, result in enumerate(pool.map(capture, tasks)):
                emit(result)
                print(index + 1, "of", len(goals), result["stop"], file=sys.stderr, flush=True)


def setup(tts_dir, asr_dir):
    global tts, model
    ort.disable_telemetry_events()
    vosk.SetLogLevel(-1)
    tts = TTS(
        model=tts_dir.name, model_dir=tts_dir, auto_download=False, intra_op_num_threads=1
    )
    model = vosk.Model(str(asr_dir))


def capture(task):
    index, goal_id, text, out = task
    seed = 4300 + index
    voice = ("F2", "M2")[index % 2]
    style = tts.get_voice_style(voice)
    np.random.seed(seed)
    signal, _ = tts.synthesize(
        text=text, lang="ko", voice_style=style, total_steps=3, speed=1.05
    )
    # Same conversion and -46 dBFS end reference as research/voice/run.py.
    raw = subprocess.run(
        [
            "ffmpeg", "-nostdin", "-v", "error", "-f", "f32le", "-ar",
            str(tts.sample_rate), "-ac", "1", "-i", "-", "-ar", str(RATE),
            "-ac", "1", "-f", "s16le", "-",
        ],
        input=signal.astype("<f4").tobytes(), stdout=subprocess.PIPE, check=True,
    ).stdout
    end = int(np.flatnonzero(np.abs(np.frombuffer(raw, dtype="<i2").astype(np.int32)) >= 164)[-1]) + 1
    raw = raw[: 2 * end]
    wav = out / f"{index + 1:02d}.wav"
    with wave.open(str(wav), "wb") as audio:
        audio.setparams((1, 2, RATE, 0, "NONE", ""))
        audio.writeframes(raw)
    return dict(
        id=goal_id,
        seed=seed,
        voice=voice,
        wav=wav.name,
        sha256=sha256(wav.read_bytes()).hexdigest(),
        speechEnd=end * 1000 / RATE,
        **recognize(model, raw),
    )


if __name__ == "__main__":
    main()
