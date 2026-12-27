"""Offline ASR diagnostics on development audio. No wall clock or speech score.

This simulation feeds complete 80 ms chunks as fast as the CPU runs. The
real-time browser study has separate scheduling, playback, and timing.
"""
import argparse
import json
from pathlib import Path
import sys
import wave

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "examples/voice"))
from zipformer import load, reviewer, Stream, RATE
from tail import projections

BLOCK = RATE * 80 // 1000 * 2


def transcribe(model, project, review, audio):
    with wave.open(str(audio)) as wav:
        assert wav.getframerate() == RATE and wav.getnchannels() == 1 and wav.getsampwidth() == 2
        raw = wav.readframes(wav.getnframes())
    pcm = raw + bytes(BLOCK * 32)
    decoder = Stream(model)
    end = len(raw) / (2 * RATE) * 1000
    prev = ""
    events = []
    tails = []
    probe = project()
    for i in range(min(250, len(pcm) // BLOCK)):
        done, text = decoder.decode(pcm[i * BLOCK:(i + 1) * BLOCK])
        if text != prev or done:
            events.append([(i + 1) * 80, text])
            prev = text
        if 8 <= i + 1 <= 80 and i % 2 and i * 80 < end:
            tip = probe(pcm[:(i + 1) * BLOCK])
            if tip and tip != text and (not tails or tip != tails[-1][1]):
                tails.append([(i + 1) * 80, tip])
        if done:
            break
    return dict(duration=round(end, 2), events=events, tails=tails, batch=review(raw))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--stream", type=Path, required=True)
    parser.add_argument("--review", type=Path, required=True)
    parser.add_argument("--audio", type=Path, required=True)
    args = parser.parse_args()
    model = load(args.stream)
    project = projections(args.stream, model)
    review = reviewer(args.review)
    for row in map(json.loads, (HERE / "development.jsonl").read_text().splitlines()):
        filename = row["id"] + "-" + row["speaker"] + ".wav"
        result = transcribe(model, project, review, args.audio / filename)
        print(json.dumps(dict(id=row["id"], **result), ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
