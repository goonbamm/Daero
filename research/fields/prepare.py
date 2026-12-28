"""Read only requested splits of the pinned WikiSQL release.

No upstream code, database or row contents are needed. Keep only column names
for labeling and questions with inert JSON selectors. Never execute SQL.
"""
import argparse
import hashlib
import json
from pathlib import Path
import tarfile

DIGEST = "755c728ab188e364575705c8641f3fafd86fb089cb8b08e8c03f01832aae0881"


def extract(archive, directory, splits):
    if hashlib.sha256(archive.read_bytes()).hexdigest() != DIGEST:
        raise ValueError("Expected the fixed Salesforce/WikiSQL data.tar.bz2")
    files = {k: {} for k in splits}
    directory.mkdir(exist_ok=True, parents=True)
    for part in files:
        if (directory / (part + ".jsonl")).exists():
            raise ValueError("Use a new directory or choose another split")
    with tarfile.open(archive, "r|bz2") as tar:
        for entry in tar:
            name = Path(entry.name).name
            split = name.split(".")[0]
            if split not in files or name not in (split + ".tables.jsonl", split + ".jsonl"):
                continue
            if not entry.isreg() or entry.size > 256 * 1024 * 1024 or name in files[split]:
                raise ValueError("Unexpected corpus file")
            with tar.extractfile(entry) as source:
                if name.endswith(".tables.jsonl"):
                    headers = {}
                    for line in source:
                        table = json.loads(line)
                        headers[table['id']] = table['header']
                    files[split][name] = headers
                else:
                    files[split][name] = [json.loads(line) for line in source]
            print(name, len(files[split][name]), flush=True)
    for part, fileset in files.items():
        headers = fileset[part + ".tables.jsonl"]
        rows = fileset[part + ".jsonl"]
        path = directory / (part + ".jsonl")
        with path.open("xb") as out:
            for index, row in enumerate(rows):
                table = row['table_id']
                keep = dict(id=index, question=row['question'], table=table,
                            headers=headers[table], target=row['sql'])
                out.write((json.dumps(keep, ensure_ascii=False, separators=(',', ':'),
                                      sort_keys=True) + '\n').encode())
        print(part, len(rows), hashlib.sha256(path.read_bytes()).hexdigest())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("splits", nargs="+", choices=("train", "dev", "test"))
    args = parser.parse_args()
    extract(args.archive, args.out, args.splits)
