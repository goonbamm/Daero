"""One more prospective draw. The original two experiments stay unchanged.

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


def briefs(seed):
    rows = draw(seed)['first']
    for item in rows:
        item['id'] = 't' + item['id'][1:]
    return rows


def encode(rows):
    return ''.join(json.dumps(row, ensure_ascii=False) + '\n' for row in rows)


def check(folder):
    original = (folder / 'third.seed').read_text()
    cases = briefs(int(original))
    assert (folder / 'third.briefs').read_text() == encode(cases)
    attempts = read_lines(folder / 'third.attempts')
    rows = [validate(row, log) for row, log in zip(cases, attempts, strict=True)]
    assert (folder / 'third.jsonl').read_text() == encode(rows)
    # Quantify exact repeats. Never draw replacements.
    def wordings(items):
        return [re.sub('[^가-힣a-zA-Z0-9]', '', row['request']) for row in items]
    known = set(wordings(read_lines(HERE / 'corpus/first.jsonl') +
                         read_lines(HERE / 'corpus/second.jsonl')))
    current = wordings(rows)
    print('Prompts', len(rows), 'completions', sum(map(len, attempts)),
          'internal repeats', len(rows) - len(set(current)),
          'previous repeats', sum(x in known for x in current))
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dir', type=Path, default=HERE / 'corpus')
    parser.add_argument('--model', type=Path)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--draw', action='store_true')
    action.add_argument('--generate', action='store_true')
    action.add_argument('--check', action='store_true')
    args = parser.parse_args()
    folder = args.dir
    if args.draw:
        folder.mkdir(parents=True, exist_ok=True)
        seed = randbits(128)
        with (folder / 'third.seed').open('x') as f:
            f.write(str(seed) + '\n')
        with (folder / 'third.briefs').open('x') as f:
            f.write(encode(briefs(seed)))
    else:
        if args.generate:
            assert args.model and hashlib.sha256(args.model.read_bytes()).hexdigest() == (
                '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597')
            run(folder, 'third', author(args.model, 3))
        check(folder)
    names = ['third.seed', 'third.briefs']
    if not args.draw:
        names.extend(['third.attempts', 'third.jsonl'])
    for name in names:
        print(name, hashlib.sha256((folder / name).read_bytes()).hexdigest())


if __name__ == '__main__':
    main()
