"""Prospective wording transfers. The original two experiments stay unchanged.

Reuse exactly the frozen selection, strata, author and retry policy. Unseal
only after both revisions have finished. The tasks are now familiar.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path
from secrets import randbits

from draw import draw
from write_cases import author, read_lines, run, validate

HERE = Path(__file__).resolve().parent


def briefs(seed, study='third'):
    rows = draw(seed)['first']
    for item in rows:
        item['id'] = study[0] + item['id'][1:]
    return rows


def encode(rows):
    return ''.join(json.dumps(row, ensure_ascii=False) + '\n' for row in rows)


def check(folder, study='third'):
    original = (folder / f'{study}.seed').read_text()
    cases = briefs(int(original), study)
    assert (folder / f'{study}.briefs').read_text() == encode(cases)
    attempts = read_lines(folder / f'{study}.attempts')
    rows = [validate(row, log) for row, log in zip(cases, attempts, strict=True)]
    assert (folder / f'{study}.jsonl').read_text() == encode(rows)
    # Quantify exact repeats. Never draw replacements.
    def wordings(items):
        return [re.sub('[^가-힣a-zA-Z0-9]', '', row['request']) for row in items]
    known = set(wordings(read_lines(HERE / 'corpus/first.jsonl') +
                         read_lines(HERE / 'corpus/second.jsonl')))
    if study == 'validation':
        known.update(wordings(read_lines(HERE / 'corpus/third.jsonl')))
    current = wordings(rows)
    print('Prompts', len(rows), 'completions', sum(map(len, attempts)),
          'internal repeats', len(rows) - len(set(current)),
          'previous repeats', sum(x in known for x in current))
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dir', type=Path, default=HERE / 'corpus')
    parser.add_argument('--model', type=Path)
    parser.add_argument('--study', choices=['third','validation'], default='third')
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--draw', action='store_true')
    action.add_argument('--generate', action='store_true')
    action.add_argument('--check', action='store_true')
    args = parser.parse_args()
    folder = args.dir
    study = args.study
    if args.draw:
        folder.mkdir(parents=True, exist_ok=True)
        seed = randbits(128)
        with (folder / f'{study}.seed').open('x') as f:
            f.write(str(seed) + '\n')
        with (folder / f'{study}.briefs').open('x') as f:
            f.write(encode(briefs(seed, study)))
    else:
        if args.generate:
            assert args.model and hashlib.sha256(args.model.read_bytes()).hexdigest() == (
                '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597')
            run(folder, study, author(args.model, 3))
        check(folder, study)
    names = [f'{study}.seed', f'{study}.briefs']
    if not args.draw:
        names.extend([f'{study}.attempts', f'{study}.jsonl'])
    for name in names:
        print(name, hashlib.sha256((folder / name).read_bytes()).hexdigest())


if __name__ == '__main__':
    main()
