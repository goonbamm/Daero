"""Check the old scale set without distributing its text a second time."""

import gzip
import hashlib
import json
import re
import sys
import unicodedata
from pathlib import Path


def normalize(text):
    return "".join(
        c
        for c in unicodedata.normalize("NFKC", text).lower()
        if c.isalpha() or c.isnumeric()
    )


def mask(text):
    return re.sub(r"\d+", "0", text)


def main():
    archives, root = map(Path, sys.argv[1:])
    expected = json.loads(
        (
            Path(__file__).resolve().parents[1] / "scale/evidence/expanded.json"
        ).read_text()
    )
    bank = {}
    for dataset in ["dev", "train"]:
        for row in map(
            json.loads, (root / dataset / "requests.jsonl").read_text().splitlines()
        ):
            bank[normalize(row["text"])] = row["id"]
    assert len(bank) == 1120
    appendix = root / "conservative" / "boundary" / "boundary.jsonl"
    for row in map(json.loads, appendix.read_bytes().splitlines()):
        if not row["target"]["requires"]:
            text = row["input"]
            bank[normalize(text)] = hashlib.sha256(text.encode()).hexdigest()[:20]
    assert len(bank) == 1200
    blurred = {mask(k): h for k, h in bank.items()}
    result = {"compared": {"primary": 1120, "manualVariants": 80}}
    for split in ("train", "valid"):
        name = f"{split}.jsonl"
        digest = hashlib.sha256()
        count = 0
        exact = set()
        skipped = set()
        with gzip.open(archives / (name + ".gz")) as f:
            for raw in f:
                digest.update(raw)
                count += 1
                normalized = normalize(json.loads(raw)["text"])
                if normalized in bank:
                    exact.add(bank[normalized])
                if mask(normalized) in blurred:
                    skipped.add(blurred[mask(normalized)])
        assert digest.hexdigest() == expected[name]
        result[split] = {
            "rows": count,
            "sha256": digest.hexdigest(),
            "exactIds": sorted(exact),
            "numericMaskIds": sorted(skipped),
        }
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
