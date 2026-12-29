"""Package a new offline comparison or verify a previously published file."""

import argparse
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
NAME = "Daero-first-answers.html"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def package(output):
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / NAME
        subprocess.run(["node", HERE / "build.mjs", path], check=True)
        html = path.read_bytes()
        info = ZipInfo(NAME, (2026, 12, 29, 0, 0, 0))
        info.external_attr = 0o100644 << 16
        info.create_system = 3
        with ZipFile(output, "x") as archive:
            archive.writestr(info, html, ZIP_DEFLATED, 9)
        print("HTML", digest(html))
        print("ZIP", digest(output.read_bytes()))


def verify():
    published = HERE.parents[1] / "demo" / "Daero-first-answers.zip"
    report = json.loads((HERE / "results.json").read_bytes())
    with ZipFile(published) as archive:
        assert archive.namelist() == [NAME]
        html = archive.read(NAME)
    assert report["html"] == digest(html)
    assert report["issues"] == []
    assert [x["width"] for x in report["details"]] == [1280, 390, 360]
    for row in report["details"]:
        assert row["cases"] == 36 and row["manualSteps"] == 128
        assert row["savedAnswers"] == 32 and row["declined"] == 4
        assert row["candidates"] == 80 and row["originalChecks"] == 117
        assert row["mismatches"] == 76
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / NAME
        subprocess.run(["node", HERE / "build.mjs", path], check=True)
        assert html == path.read_bytes()
    print("Rebuilt the comparison and checked its 36 saved cases and browser report.")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with Python assertions enabled")
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("output", type=Path, nargs="?")
    args = cli.parse_args()
    if args.output:
        package(args.output)
    else:
        verify()
