"""Measure names, prices and horizontal cutting gaps in saved Chromium prints."""

import hashlib
import json
import subprocess
import sys
from itertools import pairwise
from pathlib import Path
from xml.etree.ElementTree import fromstring
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent


def layout(raw, corrected):
    xml = subprocess.run(
        ["pdftotext", "-bbox", "-", "-"], input=raw, check=True, stdout=subprocess.PIPE
    ).stdout
    pages = fromstring(xml).findall(".//{*}page")
    assert len(pages) == 1
    words = [
        (word.text, *(float(word.attrib[k]) for k in ("xMin", "yMin", "xMax", "yMax")))
        for word in pages[0].findall(".//{*}word")
    ]
    expected = {
        "솔잎": "4,500",
        "유자": "5,000",
        "편백": "5,500" if corrected else "6,000",
        "무향": "4,000",
    }
    # Every candidate shows at least one list with a separator. Do not use
    # the unrelated input fields, summary or two-column table as labels.
    lines = []
    for i, t in enumerate(words):
        if t[0] != "·":
            continue
        row = words[i - 1 : i + 2]
        assert row[0][0] in expected and row[2][0] == expected[row[0][0]]
        assert max(w[2] for w in row) < min(w[4] for w in row)
        assert row[0][3] < row[1][1] < row[2][1]
        box = [
            min(w[1] for w in row),
            min(w[2] for w in row),
            max(w[3] for w in row),
            max(w[4] for w in row),
        ]
        lines.append(
            {
                "name": row[0][0],
                "amount": row[2][0],
                "points": [round(v, 2) for v in box],
            }
        )
    assert len(lines) >= 4 and len(lines) % 4 == 0
    assert all(
        [r["name"] for r in lines[i : i + 4]] == list(expected)
        for i in range(0, len(lines), 4)
    )
    gaps = [b["points"][1] - a["points"][3] for a, b in pairwise(lines)]
    assert min(gaps) > 0
    return {
        "pages": 1,
        "separatedRows": lines,
        "minVerticalGapMm": round(min(gaps) * 25.4 / 72, 2),
    }


def check(read):
    meta = json.loads(read("info.json"))
    renderer = json.loads((HERE.parent / "data/render.json").read_bytes())
    assert all(meta[k] == renderer[k] for k in ["css", "js", "browser"])
    assert len(meta["files"]) == 8
    report = []
    for item in meta["files"]:
        raw = read(item["name"])
        assert hashlib.sha256(raw).hexdigest() == item["sha256"]
        record = layout(raw, item["label"] == "after")
        report.append({**item, **record})
    return report


if __name__ == "__main__":
    if len(sys.argv) == 2:
        directory = Path(sys.argv[1])
        print(
            json.dumps(
                check(lambda key: (directory / key).read_bytes()),
                indent=2,
                ensure_ascii=False,
            )
        )
    else:
        with ZipFile(HERE / "prints.zip") as z:
            result = check(z.read)
        assert result == json.loads((HERE / "rows.json").read_bytes())
        print("Verified eight A4 pages and corrected label amounts")
