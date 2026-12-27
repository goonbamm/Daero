"""Offline endpoint sensitivity on the first three released speech sets.

Compare the real gate, including its changing-energy grace, at five initial
audio alignments. A gate only sees the current and previous 80 ms blocks.
The scorer subtracts the trimmed WAV length after the decision.
"""
import argparse
import json
from pathlib import Path
import sys
import wave

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "examples/voice"))
from zipformer import Endpoint, RATE, load

N = RATE * 80 // 1000
QUIET = tuple(range(10, 17))
LEADS = range(0, 80, 16)
FINE = range(0, 648, 8)
PRIOR_CUTS = {"f12", "s09", "s21", "s36"}


def observe(model, path, lead):
    import numpy as np
    with wave.open(str(path)) as audio:
        assert audio.getframerate() == RATE
        assert audio.getnchannels() == 1 and audio.getsampwidth() == 2
        samples = np.frombuffer(audio.readframes(audio.getnframes()), dtype="<i2")
    samples = np.pad(samples, (RATE * lead // 1000, 0))
    values = samples.astype(np.float32) / 32768
    padded = np.pad(values, (0, N * 45 + (-len(values)) % N))
    stream = model.create_stream()
    for i, block in enumerate(padded.reshape(-1, N)[:250]):
        stream.accept_waveform(RATE, block)
        while model.is_ready(stream):
            model.decode_stream(stream)
        peak = float(np.max(np.abs(block)))
        rms = float(np.sqrt(np.mean(block ** 2)))
        yield i + 1, model.is_endpoint(stream), peak, rms


def score(path, lead, blocks):
    gates = [Endpoint(min_silence=k, cap=16, active_cap=96) for k in QUIET]
    ends = [None] * len(gates)
    for i, boundary, peak, rms in blocks:
        for j, gate in enumerate(gates):
            if ends[j] is None and gate.confirm(boundary, peak > .01, rms):
                ends[j] = i
        if None not in ends:
            break
    if None in ends:
        raise ValueError(f"No endpoint within probe for {path.stem} at {lead} ms")
    with wave.open(str(path)) as wav:
        length = wav.getnframes() + RATE * lead // 1000
    return [path.stem, lead, *[i * N - length for i in ends]]


def emit(rows, fine=False):
    offsets = FINE if fine else LEADS
    expected = len(PRIOR_CUTS) if fine else 120
    assert len(rows) == expected * len(offsets)
    assert len(set(r[0] for r in rows)) == expected
    assert len(set((r[0], r[1]) for r in rows)) == len(rows)
    for r in rows:
        assert r[1] in offsets and len(r) == len(QUIET) + 2
        if fine:
            assert r[0].split("-")[0] in PRIOR_CUTS
    print(json.dumps(dict(sampleRate=RATE, minimumQuiet=QUIET, cap=16,
                          activeCap=96, rows=sorted(rows)), separators=(",", ":")))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--stream", type=Path, required=True)
    parser.add_argument("--audio", type=Path, nargs=3, required=True,
                        help="first, second and third WAV directories in order")
    parser.add_argument("--fine", action="store_true", help="inspect four prior cutoffs at 8 ms intervals")
    args = parser.parse_args()
    model = load(args.stream)
    rows = []
    for name, directory in zip(("first", "second", "third"), args.audio):
        for row in map(json.loads, (HERE / f"corpus/{name}.jsonl").read_text().splitlines()):
            if args.fine and row["id"] not in PRIOR_CUTS:
                continue
            path = directory / (row["id"] + "-" + row["speaker"] + ".wav")
            for lead in (FINE if args.fine else LEADS):
                rows.append(score(path, lead, observe(model, path, lead)))
    emit(rows, args.fine)


if __name__ == "__main__":
    main()
