"""Build and inspect the single-file Daero Records demo, including live weights."""

import argparse
import gzip
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

VIEW = Path(__file__).resolve().parent
LOCAL = VIEW.parent
sys.path.insert(0, str(LOCAL.parent / "factors"))
sys.path.insert(0, str(LOCAL))
import analyze as factors
import report as local
from report import s

ROOT = s.prior.ROOT
NAME = "Daero-records-lab"
DEST = ROOT / "demo" / (NAME + ".zip")


def packed(folder, name):
    model = folder / "model"
    raw = gzip.decompress((model / (name + ".json.gz")).read_bytes())
    assert (
        hashlib.sha256(raw).hexdigest()
        == s.read(model / "training.json")[name]["sha256"]
    )
    return json.loads(raw)


def archive(module):
    stats = module.report()
    assert stats == s.read(module.SUMMARY)
    rows = {}
    for line in module.TRIALS.read_bytes().splitlines()[1:-1]:
        r = json.loads(line)
        pred = r["prediction"]
        rows.setdefault(r["id"], {})[r["arm"]] = {
            "source": pred["source"] if pred else None,
            "nodes": [
                [n["op"], n["unit"], n["scope"], n.get("value")]
                for n in pred["nodes"]
                if n["op"] != "none"
            ]
            if pred
            else [],
            "ns": r["ns"],
            "verdict": r["score"]["verdict"],
            "reason": r["score"]["reason"],
        }
    assert len(rows) == 80 and all(len(v) == 4 for v in rows.values())
    return {
        "lock": stats["lock"],
        "rows": rows,
        "goals": module.s.load(),
        "counts": {
            k: {**v["summary"], "external": len(v["unsupported"]["emitted"])}
            for k, v in stats["models"].items()
        },
    }


def payload():
    return {
        "archive": {"local": archive(local), "factors": archive(factors)},
        "examples": s.read(VIEW / "examples.json"),
        "weights": {
            "base": packed(s.FACTORS, "plus"),
            "local": packed(LOCAL, "aligned"),
        },
        "files": {
            str(path.relative_to(ROOT)): s.digest(path)
            for path in (
                VIEW / "index.html",
                VIEW / "lab.js",
                VIEW / "style.css",
                VIEW / "bundle.mjs",
                VIEW / "build.py",
                ROOT / "public/widgets.css",
                ROOT / "public/logo.svg",
            )
        },
    }


def markup(data):
    source = (VIEW / "index.html").read_text()
    js = subprocess.run(
        ["node", VIEW / "bundle.mjs"], check=True, stdout=subprocess.PIPE
    ).stdout.decode()
    css = (VIEW / "style.css").read_text()
    widget = (
        (ROOT / "public/widgets.css")
        .read_text()
        .replace("url('./valley.webp')", "none")
    )
    raw = json.dumps(
        data, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).replace("<", r"\u003c")
    if re.search("</style", css + widget, re.IGNORECASE) or re.search(
        "</script", js, re.IGNORECASE
    ):
        raise ValueError("Unescaped end tag")
    for k, body in [
        ("style", f"<style>{css}</style>"),
        ("widget", f'<style id="widget-css" media="not all">{widget}</style>'),
        ("logo", (ROOT / "public/logo.svg").read_text()),
        ("payload", f'<script id="records" type="application/json">{raw}</script>'),
        ("script", f"<script>{js}</script>"),
    ]:
        key = f"<!-- {k} -->"
        assert source.count(key) == 1
        source = source.replace(key, body)
    return source.encode()


def build(out, data):
    out.mkdir(exist_ok=True, parents=True)
    html = markup(data)
    path = out / (NAME + ".html")
    path.write_bytes(html)
    with ZipFile(out / DEST.name, "w") as z:
        for name, buf in [
            (path.name, html),
            ("LICENSE", (ROOT / "LICENSE").read_bytes()),
        ]:
            z.writestr(ZipInfo(name), buf, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(path.name, len(html), "bytes", hashlib.sha256(html).hexdigest())


def check(data):
    with ZipFile(DEST) as z:
        assert z.namelist() == [NAME + ".html", "LICENSE"] and all(
            f.file_size < 4_000_000 for f in z.infolist()
        )
        assert (
            z.testzip() is None and z.read("LICENSE") == (ROOT / "LICENSE").read_bytes()
        )
        html = z.read(NAME + ".html").decode()
    tag = '<script id="records" type="application/json">'
    assert html.count(tag) == 1
    raw = html.split(tag)[1].split("</script>", 1)[0]
    assert "<" not in raw and json.loads(raw) == data
    assert (VIEW / "style.css").read_text() in html
    assert "default-src 'none'" in html
    print(
        "Verified live weights, prompts, all 640 outputs, source fingerprints and license."
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    p.add_argument("--output", type=Path, default=ROOT / "dist")
    a = p.parse_args()
    if a.check:
        check(payload())
    else:
        build(a.output, payload())
