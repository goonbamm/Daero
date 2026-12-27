"""Re-evaluate only the endpoint predicate as the leading silence changes.

The observations use opened development or previously published evaluation
data. The recognizer runs once per alignment, not once per policy. No wall
clock timing or browser work. Do not compare results as a speech success rate.
"""
from argparse import ArgumentParser
from pathlib import Path
import json
import sys
import wave
from hashlib import sha256

import numpy as np
from segments import BLOCK, RATE, load, HERE
from zipformer import Endpoint


def trace(model, audio, delay):
    start = delay * RATE // 1000
    raw = np.concatenate((np.zeros(start, np.float32), audio, np.zeros(50 * BLOCK, np.float32)))
    end = (start + len(audio)) * 1000 / RATE
    stream = model.create_stream()
    policies = [Endpoint(10, 16), Endpoint(10, 16, 96)]
    result = [None] * len(policies)
    for i in range(0, len(raw) - BLOCK + 1, BLOCK):
        pcm = raw[i:i + BLOCK]
        stream.accept_waveform(RATE, pcm)
        while model.is_ready(stream):
            model.decode_stream(stream)
        boundary = model.is_endpoint(stream)
        voiced = float(np.max(np.abs(pcm))) > .01
        rms = float(np.sqrt(np.mean(pcm ** 2)))
        for j, policy in enumerate(policies):
            if result[j] is None and policy.confirm(boundary, voiced, rms):
                result[j] = round((i + BLOCK) * 1000 / RATE - end, 1)
        if None not in result:
            assert result[0] <= result[1]
            return result
    return result


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('model', type=Path)
    parser.add_argument('group', choices=['dev', 'first', 'second'])
    parser.add_argument('directory', type=Path)
    parser.add_argument('--only', nargs='+', help='diagnostic subset of opened IDs')
    args = parser.parse_args()
    corpus = (HERE / 'development.jsonl' if args.group == 'dev'
              else HERE / 'corpus' / (args.group + '.jsonl'))
    model = load(args.model)
    rows = []
    for g in map(json.loads, corpus.read_text().splitlines()):
        if args.only and g['id'] not in args.only:
            continue
        file = args.directory / (g['id'] + '-' + g['speaker'] + '.wav')
        with wave.open(str(file)) as wav:
            assert wav.getframerate() == RATE and wav.getnchannels() == 1 and wav.getsampwidth() == 2
            pcm = np.frombuffer(wav.readframes(wav.getnframes()), dtype='<i2')
            audio = pcm.astype(np.float32) / 32768
        row = dict(id=g['id'], sha=sha256(file.read_bytes()).hexdigest(),
                   placements=[[d, *trace(model, audio, d)] for d in range(0, 80, 16)])
        rows.append(row)
        print(g['id'], file=sys.stderr, flush=True)
    print(json.dumps(dict(group=args.group, rows=rows), separators=(',', ':')))


if __name__ == '__main__':
    main()
