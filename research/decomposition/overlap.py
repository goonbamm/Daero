"""Search the Git archive at the freeze and both stages of the training stream."""

from pathlib import Path
from itertools import chain
import re, json, subprocess, tarfile
from context import contextual
from corpus import examples


def normalize(s):
    return re.sub(r"[^가-힣a-z0-9]", "", s.lower())


goals = sum(
    (
        json.loads(Path(__file__).with_name(f).read_text())
        for f in ("open.json", "held.json")
    ),
    [],
)
inputs = {g["id"]: normalize(g["text"]) for g in goals}
train = {normalize(s) for s, _, _ in chain(examples(), contextual())}
files = {key: [] for key in inputs}
count = 0
with subprocess.Popen(["git", "archive", "191df47"], stdout=subprocess.PIPE) as proc:
    with tarfile.open(mode="r|", fileobj=proc.stdout) as archive:
        for item in archive:
            if not item.isfile() or not item.name.endswith(
                (
                    ".md",
                    ".js",
                    ".mjs",
                    ".py",
                    ".txt",
                    ".json",
                    ".jsonl",
                    ".ts",
                    ".html",
                    ".csv",
                    ".css",
                    ".yml",
                    ".yaml",
                )
            ):
                continue
            content = normalize(
                archive.extractfile(item).read().decode(errors="ignore")
            )
            count += 1
            for key, text in inputs.items():
                if text in content:
                    files[key].append(item.name)
    proc.stdout.read()
    assert proc.wait() == 0
print(
    json.dumps(
        dict(
            freeze="191df47",
            files=count,
            normalizedTraining=len(train),
            requests=len(inputs),
            distinct=len(set(inputs.values())),
            exactTraining=[k for k, v in inputs.items() if v in train],
            matchedFiles=files,
        ),
        indent=2,
    )
)
