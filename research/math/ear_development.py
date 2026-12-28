"""Read the 225 held-out development utterances. No wall-clock claims.

The two decoders see exactly the same stored encoder outputs. Transducer
word decoding and CTC numeric cues are separate. Use the original training
split only. This script never opens the official test file.
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

from acoustics import Transducer
from ear import Head, greedy
from number_review import reading


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_dev(directory, model_path, zip_batch, out):
    items = [json.loads(line) for line in (directory / 'train-speech.jsonl').read_text().splitlines()]
    if not (len(items) == 1025 and len([r for r in items if r['group'] == 't']) == 800):
        raise ValueError('Expected the full training split')
    head = Head(model_path)
    decoder = Transducer(zip_batch)
    results = []
    for row in items:
        if row['group'] != 'd':
            continue
        if row['speaker'] not in ('F5', 'M5') or not row['id'].startswith('d'):
            raise ValueError('Development group mismatch')
        file = row['id'] + '-' + row['speaker']
        path = directory / 'train-feats' / (file + '.npy')
        frames = np.load(path, allow_pickle=False).astype('f')
        text = ''.join(t for _, t in decoder(frames)).strip()
        hint = reading(greedy(head(frames), head.labels))
        results.append(dict(id=row['id'][1:], speaker=row['speaker'], seed=row['seed'],
                            wav=digest(directory / 'train-wav' / (file + '.wav')),
                            features=digest(path), words=text, cues=hint))
        if len(results) % 50 == 0:
            print(len(results), flush=True)
    header = dict(kind='development', count=len(results), model=digest(model_path),
                  manifest=digest(directory / 'train-speech.jsonl'))
    with out.open('x', encoding='utf8') as output:
        for result in [header] + results:
            print(json.dumps(result, separators=(',', ':'), ensure_ascii=False), file=output)
    print(len(results), 'development pairs')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ['directory', 'model', 'zip_batch', 'out']:
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    read_dev(args.directory, args.model, args.zip_batch, args.out)
