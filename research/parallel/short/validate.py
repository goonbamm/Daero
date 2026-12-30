"""Verify provenance and assemble fold-restricted training pairs. Stdlib only."""

import argparse
import hashlib
import json
import re
import statistics
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

SOURCE = Path("/workspace/scratch/daero-goal-data/verified-04/conservative")
ROWS = Path(__file__).with_name("short.jsonl")
CHECKSUMS = {
    "examples.jsonl": "274d1fa4983ebd8328e8c2d76ef87163352a9954bb19c0ca91cf4bf226fb1d28",
    "groups.jsonl": "95a2fda3202c30ef56eda85e236af50d3f54196c356d7ae683b3c38ba2152af8",
}
FIELDS = {"text", "original", "fold", "root", "status", "note"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def digest(buf):
    return hashlib.sha256(buf).hexdigest()


def canonical(text):
    text = unicodedata.normalize("NFKC", text).casefold()
    return "".join(c for c in text if c.isalnum())


def source_lines(folder, name):
    raw = (Path(folder) / name).read_bytes()
    require(digest(raw) == CHECKSUMS[name], f"{name} differs from verified-04")
    return raw.splitlines()


def source_index(folder):
    groups = map(json.loads, source_lines(folder, "groups.jsonl"))
    index = (g for g in groups if g["file"] == "examples.jsonl")
    lines = source_lines(folder, "examples.jsonl")
    inputs = set()
    originals = {}
    lengths = defaultdict(list)
    for i, (raw, meta) in enumerate(zip(lines, index, strict=True), 1):
        require(meta["line"] == i and meta["sha256"] == digest(raw), f"source row {i}")
        row = json.loads(raw)
        inputs.add(canonical(row["input"]))
        if row["target"]["action"] != "build":
            continue
        key = digest(row["input"].encode("utf-8"))[:20]
        require(key not in originals, f"duplicate source fingerprint {key}")
        program = json.dumps(row["target"], sort_keys=True)
        originals[key] = (meta, row["target"], program)
        lengths[program].append(len(row["input"]))
    require(len(lengths) == 160 and all(len(x) == 3 for x in lengths.values()), "source size")
    return inputs, originals, lengths


def validate(folder=SOURCE, path=ROWS):
    inputs, originals, lengths = source_index(folder)
    programs = set()
    roots = Counter()
    folded = {}
    verified = []
    for i, line in enumerate(Path(path).read_bytes().splitlines(), 1):
        row = json.loads(line)
        where = f"short.jsonl line {i}"
        require(isinstance(row, dict) and set(row) == FIELDS, f"{where}: fields")
        for field in FIELDS - {"fold"}:
            value = row[field]
            ok = isinstance(value, str) and value and value == value.strip()
            require(ok, f"{where}: {field}")
        require(type(row["fold"]) is int and row["fold"] in range(5), f"{where}: fold")
        require(row["status"] in ("keep", "hold"), f"{where}: status")
        require(row["original"] in originals, f"{where}: unknown build input")
        meta, target, program = originals[row["original"]]
        require(row["root"] == meta["root"] and row["fold"] == meta["fold"], f"{where}: group")
        require(folded.setdefault(row["root"], row["fold"]) == row["fold"], f"{where}: split")
        require(program not in programs, f"{where}: duplicate program")
        programs.add(program)
        roots[row["root"]] += 1
        text = row["text"]
        require(text.isprintable() and re.search("[가-힣]", text), f"{where}: Korean text")
        # Allow units only, never technical keys, program syntax or identifiers.
        words = set(re.findall("[A-Za-z]+", text))
        require(words <= {"cm", "mm", "km", "g", "K"}, f"{where}: tag")
        require(not re.search(r"[\[\]{}_<>=]|값\d+|\d{10,}", text), f"{where}: metadata")
        require(len(text) < min(lengths[program]), f"{where}: no shorter than shortest original")
        norm = canonical(text)
        require(norm not in inputs, f"{where}: duplicate input")
        inputs.add(norm)
        verified.append((row, target))
    require(programs == lengths.keys(), "missing build target")
    require(len(roots) == 80 and set(roots.values()) == {2}, "expected 80 roots × 2 targets")
    require(Counter(folded.values()) == Counter({k: 16 for k in range(5)}), "fold imbalance")
    return verified


def training_rows(verified, *, heldout_fold):
    """Use only with validate() output; never emit provenance or hold records."""
    require(type(heldout_fold) is int and heldout_fold in range(5), "heldout_fold must be 0–4")
    return [
        {"input": row["text"], "target": target}
        for row, target in verified
        if row["status"] == "keep" and row["fold"] != heldout_fold
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", nargs="?", type=Path, default=SOURCE)
    args = parser.parse_args()
    verified = validate(args.source)
    sizes = [len(row["text"]) for row, _ in verified]
    print("rows", len(verified), "statuses", dict(Counter(row["status"] for row, _ in verified)))
    print("characters", min(sizes), statistics.mean(sizes), max(sizes))
    for fold in range(5):
        fit = training_rows(verified, heldout_fold=fold)
        excluded = {
            row["text"]
            for row, _ in verified
            if row["fold"] == fold or row["status"] == "hold"
        }
        for pair in fit:
            require(set(pair) == {"input", "target"}, "unexpected training metadata")
            require(pair["input"] not in excluded, "excluded training input")
        require(len(fit) + len(excluded) == len(verified), "fit size mismatch")
        print(f"exclude fold {fold}: {len(fit)} training additions")


if __name__ == "__main__":
    main()
