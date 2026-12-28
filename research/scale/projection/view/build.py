"""Make the portable Flow lab or check its embedded programs without a browser."""

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import results

from results import s  # isort: skip

ROOT = s.ROOT
NAME = "Daero-flow-lab"


def payload():
    stats = results.build(results.FOLDER)
    assert stats == s.read(results.FOLDER / "summary.json")
    dev = s.read(s.SCALE.parent / "flow/reading.json")
    models = {}
    for name, report in stats["models"].items():
        path = results.FOLDER / (name + ".jsonl")
        rows = {}
        for line in path.read_bytes().splitlines()[1:-1]:
            item = json.loads(line)
            obs = item["score"]
            prediction = item["prediction"]
            rows.setdefault(item["id"], {})[item["arm"]] = {
                "source": prediction["source"] if prediction else None,
                "nodes": prediction["nodes"] if prediction else None,
                "verdict": obs["verdict"],
                "reason": obs["reason"],
                "ns": item["ns"],
            }
        assert len(rows) == 64 and all(
            set(pair) == set(s.ARMS) for pair in rows.values()
        )
        models[name] = {"rows": rows, "summary": report["summary"]}
    return {
        "goals": s.load(),
        "samples": {
            g["id"]: {"values": s.vectors(g), "expected": s.expected(g)[-1]}
            for g in s.load()
        },
        "models": models,
        "lock": stats["lock"],
        "examples": [dev[k]["text"] for k in [1, 7, 10]],
        "sources": {
            k: s.digest(HERE / k)
            for k in ("index.html", "style.css", "lab.js", "bundle.mjs", "build.py")
        },
        "css": s.digest(ROOT / "public/widgets.css"),
        "logo": s.digest(ROOT / "public/logo.svg"),
    }


def page(data):
    source = (HERE / "index.html").read_text()
    css = (HERE / "style.css").read_text()
    widget = (
        (ROOT / "public/widgets.css")
        .read_text()
        .replace("url('./valley.webp')", "none")
    )
    logo = (ROOT / "public/logo.svg").read_text()
    script = subprocess.run(
        ["node", HERE / "bundle.mjs"],
        check=True,
        stdout=subprocess.PIPE,
        encoding="utf-8",
    ).stdout
    raw = json.dumps(
        data, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).replace("<", r"\u003c")
    if re.search(r"</style", css + widget, re.IGNORECASE) or re.search(
        r"</script", script, re.IGNORECASE
    ):
        raise ValueError("Unexpected closing tag")
    for key, part in [
        ("logo", logo),
        ("style", f"<style>{css}</style>"),
        ("widget", f'<style media="not all" id="widget-css">{widget}</style>'),
        ("payload", f'<script id="records" type="application/json">{raw}</script>'),
        ("app", f"<script>{script}</script>"),
    ]:
        marker = f"<!-- {key} -->"
        assert source.count(marker) == 1
        source = source.replace(marker, part)
    return source.encode("utf-8")


def save(out, data):
    out.mkdir(exist_ok=True, parents=True)
    raw = page(data)
    file = out / (NAME + ".html")
    file.write_bytes(raw)
    with ZipFile(out / (NAME + ".zip"), "w") as z:
        for name, buf in [
            (file.name, raw),
            ("LICENSE", (ROOT / "LICENSE").read_bytes()),
        ]:
            z.writestr(ZipInfo(name), buf, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(file.name, len(raw), "bytes", hashlib.sha256(raw).hexdigest())


def check(archive, data):
    with ZipFile(archive) as z:
        assert z.namelist() == [NAME + ".html", "LICENSE"]
        assert all(x.file_size < 2000000 for x in z.infolist())
        assert z.testzip() is None
        assert z.read("LICENSE") == (ROOT / "LICENSE").read_bytes()
        html = z.read(NAME + ".html").decode()
    marker = '<script id="records" type="application/json">'
    assert html.count(marker) == 1
    raw = html.split(marker)[1].split("</script>", 1)[0]
    assert "<" not in raw and json.loads(raw) == data
    assert (HERE / "style.css").read_text() in html
    print("Embedded goals, all 384 outputs, study results and license verified.")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    p.add_argument("--output", type=Path, default=ROOT / "dist")
    args = p.parse_args()
    if args.check:
        check(ROOT / "demo" / (NAME + ".zip"), payload())
    else:
        save(args.output, payload())
