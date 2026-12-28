"""Search the frozen tree, not the current tree that includes the test prompts."""

import json
from pathlib import Path
import subprocess
import tarfile
from signatures import normalize

goals = json.loads(Path(__file__).with_name("goals.json").read_text())
goals += json.loads(Path(__file__).with_name("short.json").read_text())
matches = {r["id"]: [] for r in goals}
count = 0
with subprocess.Popen(["git", "archive", "4405392"], stdout=subprocess.PIPE) as proc:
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
            for r in goals:
                if normalize(r["text"]) in content:
                    matches[r["id"]].append(item.name)
    proc.stdout.read()
    assert proc.wait() == 0
print(
    json.dumps(
        dict(commit="4405392", fileCount=count, matchedFiles=matches),
        ensure_ascii=False,
        indent=2,
    )
)
