"""Emit prefix diagnostics for the marked dev combinations, in source order."""

import json
import sys
from collections import Counter

COUNTS = {"GROUP+HIGH": 14, "GROUP+NEG+MEAN": 5, "MUL+LOW": 6, "DISTINCT+UPSERT": 5}

# Interleave entities. A later observation can displace an extreme or leave it intact.
KEYS = "봄달봄별달봄별달"
PAIRS = [(8, 4), (3, 9), (7, 6), (2, 5), (6, 3), (5, 2), (4, 2), (9, 8)]
# Independent hand calculations for the observations above, including negative
# differences and ratios whose order differs from that of the numerator.
VALUES = {
    "MUL": [32, 27, 42, 10, 18, 10, 8, 72],
    "ADD": [12, 12, 13, 7, 9, 7, 6, 17],
    "SUB": [4, -6, 1, -3, 3, 3, 2, 1],
    "DIV": [2, 1/3, 7/6, 0.4, 2, 2.5, 2, 1.125],
    "single": [4, 7, 9, 2, 3, 4, 6, 11],
}


def traces(combo, labels):
    if combo == "DISTINCT+UPSERT":
        # Repeated positives, removal, and re-entry at the original position.
        rows = [["봄", False], ["달", True], ["봄", True], ["달", True],
                ["봄", False], ["별", True], ["달", False], ["봄", True]]
        return "list", rows, [[], ["달"], ["봄", "달"], ["봄", "달"],
                              ["달"], ["달", "별"], ["별"], ["봄", "별"]]

    if combo == "GROUP+NEG+MEAN":
        # The first key is initially excluded. Its first eligible row comes
        # second. A key with only excluded observations never appears.
        rows = [["봄", 31, True], ["달", 7, False], ["봄", 10, False],
                ["별", 42, True], ["달", 4, False], ["봄", 2, False],
                ["봄", 14, True], ["달", 5, False]]
        return "table", rows, [
            [], [["달", 7]], [["달", 7], ["봄", 10]], [["달", 7], ["봄", 10]],
            [["달", 5.5], ["봄", 10]], [["달", 5.5], ["봄", 6]],
            [["달", 5.5], ["봄", 6]], [["달", 16/3], ["봄", 6]],
        ]

    op = next((tag for tag in ("ADD", "SUB", "MUL", "DIV") if tag in labels), "single")
    values = VALUES[op]
    nums = PAIRS if op != "single" else [(x,) for x in values]
    rows = [[key, *pair] if "KEY" in labels else list(pair)
            for key, pair in zip(KEYS, nums)]
    if "GROUP" not in labels:
        return "show", rows, [min(values[:i]) for i in range(1, len(rows) + 1)]

    extreme = min if "LOW" in labels else max
    expected = []
    for i in range(1, len(rows) + 1):
        prefix = list(zip(KEYS[:i], values[:i]))
        expected.append([[key, extreme(x for k, x in prefix if k == key)]
                         for key in dict.fromkeys(KEYS[:i])])
    return "table", rows, expected


def diagnostics(source):
    counts = Counter()
    for line in source:
        item = json.loads(line)
        text = item["text"]
        labels = {}
        for tag, start, end in item["spans"]:
            labels.setdefault(tag, []).append(text[start:end])
        for combo in COUNTS:
            if not set(combo.split("+")).issubset(labels):
                continue
            counts[combo] += 1
            fields = [["text", labels["KEY"][0]]] if "KEY" in labels else []
            fields.extend(["num", name] for name in labels.get("NUM", []))
            if "FLAG" in labels:
                fields.append(["check", labels["FLAG"][0]])
            output, rows, expected = traces(combo, labels)
            assert len(expected) == len(rows) and all(len(r) == len(fields) for r in rows)
            yield dict(id=f"H{sum(counts.values()):02d}", text=text, combo=combo,
                       fields=fields, output=output, rows=rows, expected=expected)
    assert counts == COUNTS, counts


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as source:
        for case in diagnostics(source):
            print(json.dumps(case, ensure_ascii=False, separators=(",", ":")))
