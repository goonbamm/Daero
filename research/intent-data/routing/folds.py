"""Keep all utterances and siblings of a calculation in the same development fold."""

import hashlib
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path


def digest(b):
    return hashlib.sha256(b).hexdigest()


def dump(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":")).encode()


def rows(path):
    return [json.loads(x) for x in path.read_bytes().splitlines()]


def make(root):
    train = root / "train"
    output = root / "conservative"
    audit = json.loads((root / "routing/report.json").read_bytes())["conservative"]
    withheld = set(audit["hold"]["union"])
    mapping = {
        x["id"]: x["root"]
        for x in rows(train / "targets.jsonl")
        if x["root"] not in withheld
    }
    ids = sorted(set(mapping.values()))
    assert len(ids) == audit["roots"] == 80
    features = defaultdict(set)
    for x in rows(train / "profiles.jsonl"):
        if x["root"] in ids:
            features[x["core"]].add(x["root"])
    assert not set(features).intersection(
        x["core"] for x in rows(root / "dev/profiles.jsonl")
    )
    # Treat all equal required-value projections as one connected component.
    families = {k: {k} for k in ids}
    for roots in features.values():
        joined = set().union(*(families[k] for k in roots))
        for key in joined:
            families[key] = joined
    groups = {tuple(sorted(group)) for group in families.values()}
    order = sorted(groups, key=lambda c: (-len(c), digest(dump(c))))
    folds = [[] for _ in range(5)]
    for component in order:
        min(folds, key=len).extend(component)
    sizes = [len(fold) for fold in folds]
    assert sizes == [16] * 5
    assignment = {k: n for n, fold in enumerate(folds) for k in fold}
    for group in features.values():
        assert len({assignment[id_] for id_ in group}) == 1
    records = []
    file_digests = {}
    for name in ["examples", "followups", "comparisons", "updates"]:
        file = name + ".jsonl"
        data = (output / file).read_bytes()
        file_digests[file] = digest(data)
        counts = Counter()
        for number, line in enumerate(data.splitlines(), start=1):
            item = json.loads(line)
            if name == "updates":
                first = item["input"]["request"]
            elif name == "followups":
                first = item["history"][0]
            else:
                first = item["input"]
            key = mapping[digest(first.encode())[:20]]
            fold = assignment[key]
            counts[fold] += 1
            records.append(
                {
                    "file": file,
                    "line": number,
                    "sha256": digest(line),
                    "root": key,
                    "fold": fold,
                }
            )
        assert len(counts) == 5 and len(set(counts.values())) == 1
    path = output / "groups.jsonl"
    path.write_bytes(b"".join(dump(x) + b"\n" for x in records))
    file_digests[path.name] = digest(path.read_bytes())
    report = {
        "folds": sizes,
        "families": len(groups),
        "multiple": [list(c) for c in order if len(c) > 1],
        "projections": len(features),
        "records": len(records),
        "files": file_digests,
    }
    (output / "manifest.json").write_text(
        json.dumps(report, indent=2) + "\n", encoding="utf-8"
    )
    return report


if __name__ == "__main__":
    print(make(Path(sys.argv[1])))
