"""Probe the endpoint gate over 80 ms frame alignments on development only.

No wall clock measurements. Hold input, transducer weights, and predictions
fixed while varying the number of consecutive silent frames and the cap on
a series of endpoint flags. Nothing here is used at inference time.
"""
from argparse import ArgumentParser
from pathlib import Path
import json
import sys
import wave
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "examples/voice"))
from zipformer import load, RATE

CANDIDATES = [(4, 9), (6, 9), (8, 9), (8, 12), (10, 16), (12, 24)]
BLOCK = RATE * 80 // 1000

def trace(model, samples, delay):
    initial = delay * RATE // 1000
    raw = np.concatenate((np.zeros(initial, np.float32), samples, np.zeros(42 * BLOCK, np.float32)))
    quiet = wait = 0
    stream = model.create_stream()
    end = 1000 * (len(samples) + initial) / RATE
    hits = [None for _ in CANDIDATES]
    for i in range(0, len(raw) - BLOCK, BLOCK):
        block = raw[i:i + BLOCK]
        stream.accept_waveform(RATE, block)
        while model.is_ready(stream):
            model.decode_stream(stream)
        quiet = 0 if np.max(np.abs(block)) > .01 else quiet + 1
        boundary = model.is_endpoint(stream)
        wait = wait + 1 if boundary else 0
        if not boundary:
            continue
        for j, (minimum, cap) in enumerate(CANDIDATES):
            if hits[j] is None and (quiet >= minimum or wait >= cap):
                hits[j] = round((i + BLOCK) * 1000 / RATE - end, 1)
        if all(t is not None for t in hits):
            break
    return hits

def main():
    parser = ArgumentParser()
    parser.add_argument("--stream", type=Path, required=True)
    parser.add_argument("--audio", type=Path, required=True)
    parser.add_argument("--sweep", help="sweep one development ID at 8 ms increments through 640 ms")
    args = parser.parse_args()
    model = load(args.stream)
    rows = []
    for row in map(json.loads, (HERE / "development.jsonl").read_text().splitlines()):
        if args.sweep and row["id"] != args.sweep:
            continue
        name = row["id"] + "-" + row["speaker"] + ".wav"
        with wave.open(str(args.audio / name)) as wav:
            assert wav.getframerate() == RATE and wav.getnchannels() == 1 and wav.getsampwidth() == 2
            x = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32)/32768
        for delay in (range(0, 648, 8) if args.sweep else range(0, 80, 16)):
            rows.append([row["id"], delay, *trace(model, x, delay)])
        print(row["id"], file=sys.stderr, flush=True)
    print(json.dumps(dict(settings=CANDIDATES, rows=rows),separators=(',',':')))

if __name__ == "__main__":
    main()
