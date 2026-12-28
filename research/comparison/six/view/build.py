"""Build a self-contained, bilingual report from verified offline evidence."""

import argparse
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

VIEW = Path(__file__).resolve().parent
sys.path.insert(0, str(VIEW.parent))
import report as results
from run import records
from suite import ROOT, cases, loads

NAME = "Daero-calculator-benchmark"


def sources():
    """Fingerprints of local source files declared by this viewer."""
    h = hashlib.sha256()
    for part in ("index.html", "style.css", "view.js", "play.js", "build.py"):
        h.update(
            part.encode() + b"\0" + hashlib.sha256((VIEW / part).read_bytes()).digest()
        )
    runtime = "expr program icons landscape program-view formula schema question-review widgets portable outline"
    for part in [ROOT / "public" / (n + ".js") for n in runtime.split()] + [
        ROOT / "public/widgets.css",
        ROOT / "public/logo.svg",
        VIEW.parents[1] / "operators.js",
        VIEW.parents[1] / "score.js",
        VIEW.parents[1] / "transfer/compact.js",
    ]:
        h.update(
            part.name.encode() + b"\0" + hashlib.sha256(part.read_bytes()).digest()
        )
    return h.hexdigest()


def labels(folder, source):
    """Attach the separate OpenUI sensitivity check only to its own run."""
    path = folder / "labels.json"
    if not path.exists():
        return None
    extra = loads(path)
    assert extra["source"] == source
    return extra["openui"]


def followup(folder, primary):
    """Offer the separate three-input study only when verified logs exist."""
    report = folder / "three.json"
    if not report.exists():
        return None
    sys.path.insert(0, str(VIEW.parents[1] / "transfer"))
    from analyze import report as validate
    from protocol import HERE as TRANSFER

    path = folder / "three.jsonl"
    stats = validate(path, folder / "three-replay.jsonl", primary)
    assert stats == loads(report)
    if stats["matchedGoals"] != 24:
        return None
    originals = {
        r["id"]: r
        for r in records(path)
        if r["event"] == "trial" and r["arm"] == "compact"
    }
    examples = []
    for g in loads(TRANSFER / "goals.json"):
        row = originals[g["id"]]
        examples.append(
            {
                "id": g["id"],
                "text": g["text"],
                "key": g["formula"],
                "raw": row["raw"],
                "reason": row["score"]["reason"],
                "finish": row["finish"],
            }
        )
    return {
        "goals": examples,
        "stats": stats["byArm"],
        "met": stats["targetMet"],
        "portable": stats["portable"],
        "labels": labels(folder, stats["source"]),
    }


def bundle(folder):
    rows = []
    payload = {}
    qwen, small, _, review = results.verify(folder)
    payload["reviews"] = {k: v["votes"] for k, v in review["byArm"].items()}
    payload["labels"] = labels(folder, qwen["source"])
    for name, stats in (("qwen", qwen), ("small", small)):
        src = folder / f"{name}.jsonl"
        payload[name] = {k: stats[k] for k in ("arms", "pairs", "lock")}
        for record in records(src):
            if record["event"] == "trial":
                rows.append(
                    {
                        k: v
                        for k, v in record.items()
                        if k not in ("event", "utc", "sha256", "installMs")
                    }
                )
            if record["event"] == "header" and name == "qwen":
                model = record["model"]
                payload["header"] = {
                    "environment": record["renderer"]["environment"],
                    "version": model["version"],
                    "load": model["loadMs"],
                    "setup": sum(v["setupMs"] for v in model["prefixes"].values()),
                }
    assert len(rows) == 336
    payload["transfer"] = followup(folder.parent / "transfer", folder / "qwen.jsonl")
    return {**payload, "goals": cases(), "rows": rows, "viewerSources": sources()}


def page(payload):
    source = (VIEW / "index.html").read_text(encoding="utf-8")
    css = (VIEW / "style.css").read_text(encoding="utf-8")
    # Reuse Daero's standalone exporter. No remote modules or sample data
    # are needed in the exported app. Scope widget styles to its preview.
    widget_css = (ROOT / "public/widgets.css").read_text(encoding="utf-8")
    widget_css = widget_css.replace("url('./valley.webp')", "none")
    esbuild = ROOT / "node_modules/.bin/esbuild"
    viewer = subprocess.run(
        [
            esbuild,
            "public/widgets.js",
            "--bundle",
            "--minify",
            "--format=esm",
            "--legal-comments=none",
        ],
        cwd=ROOT,
        check=True,
        stdout=subprocess.PIPE,
        encoding="utf-8",
    ).stdout
    script = subprocess.run(
        [
            esbuild,
            "view.js",
            "--bundle",
            "--minify",
            "--define:GENLET_VIEWER=" + json.dumps(viewer),
            "--format=iife",
            "--legal-comments=none",
        ],
        cwd=VIEW,
        check=True,
        stdout=subprocess.PIPE,
        encoding="utf-8",
    ).stdout
    logo = (ROOT / "public/logo.svg").read_text(encoding="utf-8")
    if re.search(r"</style", css + widget_css, re.IGNORECASE) or re.search(
        r"</script", script, re.IGNORECASE
    ):
        raise ValueError("Unsafe embedded source")
    raw = json.dumps(
        payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).replace("<", r"\u003c")
    for key, item in [
        ("style", f"<style>{css}</style>"),
        ("widget", f'<style id="widget-css" media="not all">{widget_css}</style>'),
        ("logo", logo),
        ("script", f"<script>{script}</script>"),
        ("data", f'<script type="application/json" id="data">{raw}</script>'),
    ]:
        marker = f"<!-- {key} -->"
        assert source.count(marker) == 1
        source = source.replace(marker, item)
    return source


def save(folder, html):
    folder.mkdir(parents=True, exist_ok=True)
    content = html.encode("utf-8")
    path = folder / (NAME + ".html")
    path.write_bytes(content)
    license_bytes = (ROOT / "LICENSE").read_bytes()
    with ZipFile(folder / (NAME + ".zip"), "w") as z:
        for entry, raw in ((path.name, content), ("LICENSE", license_bytes)):
            z.writestr(ZipInfo(entry), raw, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(path.name, len(content), "bytes")


def verify_viewer(archive, payload):
    """Read the shipped artifact without extracting it or running JavaScript."""
    with ZipFile(archive) as z:
        assert [item.filename for item in z.infolist()] == [NAME + ".html", "LICENSE"]
        assert all(item.file_size < 2_000_000 for item in z.infolist())
        assert z.testzip() is None
        assert z.read("LICENSE") == (ROOT / "LICENSE").read_bytes()
        html = z.read(NAME + ".html").decode()
    marker = '<script type="application/json" id="data">'
    assert html.count(marker) == 1
    raw = html.split(marker)[1].split("</script>", 1)[0]
    assert "<" not in raw and json.loads(raw) == payload
    assert payload["labels"] is not None and payload["transfer"]["labels"] is not None
    assert (VIEW / "style.css").read_text() in html
    print("Verified archive, license, viewer sources and every embedded result.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--input", type=Path, default=ROOT / "research/results/comparison/six"
    )
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify data in the released ZIP without a browser",
    )
    args = parser.parse_args()
    data = bundle(args.input)
    if args.check:
        verify_viewer(ROOT / "demo" / (NAME + ".zip"), data)
    else:
        save(args.output, page(data))
