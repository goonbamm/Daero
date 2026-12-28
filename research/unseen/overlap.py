"""Scan the pre-evaluation revision for literal and normalized prompt reuse.

Run from the repository root in a Git checkout containing the frozen commit.
This can detect exact copies. It cannot exclude semantic or structural overlap.
"""
import json
import re
import subprocess
import sys
import tarfile
import unicodedata
from collections import Counter
from pathlib import Path

assert len(sys.argv) <= 2
DIRECTORY, REVISION = {
    "first": ("cases", "6128a0157c5468fc11f7a5b476aec412d48cd3aa"),
    "second": ("cases2", "d58cf00e0a405128ddd2512bf29686f2ee1fc9c5"),
    "final": ("cases3", "f0946329c34a3cfcbd69a0fe72f2673994715f5e"),
}[sys.argv[1] if len(sys.argv) > 1 else "first"]
ROOT = Path(__file__).parent


def normalize(text):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", text).casefold())


def main():
    rows = [json.loads(line) for case in sorted((ROOT / DIRECTORY).glob("*.jsonl"))
            for line in case.read_text().splitlines()]
    names = [normalize(row["request"]) for row in rows]
    assert len(rows) == 72 and all(names)
    assert len({row["id"] for row in rows}) == len(rows)
    print("Prompts", len(rows), "repeated normalized forms",
          sum(n - 1 for n in Counter(names).values()))
    # Source files, Markdown, stored prompts and recorded attempts.
    # Skip binary bundles. The source and generated JS are scanned separately.
    checked = 0
    matches = []
    search = re.compile("|".join(re.escape(name) for name in names))
    with subprocess.Popen(["git", "archive", REVISION], stdout=subprocess.PIPE) as proc:
        with tarfile.open(fileobj=proc.stdout, mode="r|") as tar:
            for item in tar:
                if not item.isfile() or not item.name.endswith((
                    ".md", ".txt", ".ts", ".js", ".json", ".jsonl", ".html", ".py", ".csv",
                )):
                    continue
                data = tar.extractfile(item).read().decode("utf-8")
                if not re.search("[가-힣]", data):
                    continue
                checked += 1
                corpus = normalize(data)
                if search.search(corpus):
                    for name, row in zip(names, rows):
                        if name in corpus:
                            matches.append((row["id"], item.name))
        assert proc.wait() == 0
    print("Korean text files scanned", checked)
    print("Normalized overlaps", matches)


if __name__ == "__main__":
    main()
