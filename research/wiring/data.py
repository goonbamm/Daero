"""Regenerate training, held-out-from-optimizer development, and overlap records."""

import json
import re
import subprocess
import sys
import tarfile
from itertools import chain
from pathlib import Path

from augment import augment
from corpus import HOLD, labels, plain, stream, tokens


def norm(s):
    return re.sub(r"[^가-힣a-z0-9]", "", s.lower())


def export(directory):
    path = Path(directory)
    path.mkdir(parents=True, exist_ok=True)
    stats = {}
    with (
        (path / "targets.jsonl").open("w") as targets,
        (path / "utterances.txt").open("w") as utterances,
        (path / "dev.jsonl").open("w") as dev,
    ):
        for generator in (stream, augment):
            total = multi = repeat = 0
            for text, g in generator():
                assert not any(pair <= labels(g) for pair in HOLD)
                total += 1
                at = [n["at"] for n in g if "at" in n]
                ts = tokens(text)
                assert len(at) == len(set(at))
                assert all("at" not in n or ts[n["at"]] == str(n["value"]) for n in g)
                multi += int(len(at) >= 2)
                repeat += int(len({ts[i] for i in at}) < len(at))
                print(
                    json.dumps(plain(g), ensure_ascii=False, separators=(",", ":")),
                    file=targets,
                )
                print(norm(text), file=utterances)
            stats[generator.__name__] = {
                "examples": total,
                "multipleLiterals": multi,
                "sameValueDifferentSlots": repeat,
            }
            for text, g in generator(384, 772):
                assert not any(pair <= labels(g) for pair in HOLD)
                print(
                    json.dumps(
                        [generator.__name__, text, plain(g)], ensure_ascii=False
                    ),
                    file=dev,
                )
    print(json.dumps(stats, indent=2))


def overlap(directory, revision, paths):
    path = Path(directory)
    training = set((path / "utterances.txt").read_text().splitlines())
    dev = {
        norm(json.loads(line)[1])
        for line in (path / "dev.jsonl").read_text().splitlines()
    }
    goals = {
        g["id"]: norm(g["text"])
        for g in chain.from_iterable(json.loads(Path(p).read_text()) for p in paths)
    }
    files = {}
    count = 0
    with subprocess.Popen(["git", "archive", revision], stdout=subprocess.PIPE) as proc:
        with tarfile.open(mode="r|", fileobj=proc.stdout) as archive:
            for item in archive:
                if not item.isfile() or Path(item.name).suffix not in {
                    ".md",
                    ".js",
                    ".py",
                    ".mjs",
                    ".txt",
                    ".json",
                    ".jsonl",
                    ".ts",
                    ".html",
                    ".csv",
                    ".css",
                    ".yml",
                    ".yaml",
                }:
                    continue
                s = norm(archive.extractfile(item).read().decode(errors="ignore"))
                count += 1
                for k, v in goals.items():
                    if v in s:
                        files.setdefault(k, []).append(item.name)
        proc.stdout.read()
        assert proc.wait() == 0
    print(
        json.dumps(
            {
                "revision": revision,
                "files": count,
                "train": len(training),
                "dev": len(dev),
                "devAlsoInTrain": len(training & dev),
                "goals": len(goals),
                "distinct": len(set(goals.values())),
                "exactTraining": [k for k, v in goals.items() if v in training],
                "exactDev": [k for k, v in goals.items() if v in dev],
                "matchedFiles": files,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    if len(sys.argv) == 2:
        export(sys.argv[1])
    else:
        overlap(sys.argv[1], sys.argv[2], sys.argv[3:])
