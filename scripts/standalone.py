"""Package or verify the single-file offline downloads."""
import argparse
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent.parent


def package(source, name, check):
    content = (ROOT / "dist" / source).read_bytes()
    entry = name + ".html"
    output = ROOT / "demo" / (name + ".zip")
    if not check:
        output.parent.mkdir(exist_ok=True)
        # Fixed timestamps and permissions keep the artifacts reproducible.
        info = zipfile.ZipInfo(entry, date_time=(1980, 1, 1, 0, 0, 0))
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        with zipfile.ZipFile(output, "w") as archive:
            archive.writestr(info, content, zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(output) as archive:
        if archive.namelist() != [entry] or archive.read(entry) != content:
            raise SystemExit(f"Rebuild demo/{output.name} with npm run demo")
    print(f"{output.name} matches dist/{source} ({len(content):,} bytes)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    package("index.html", "Daero", args.check)
    package("Daero-study.html", "Daero-study", args.check)
    package("Daero-goals.html", "Daero-goals", args.check)
    package("Daero-compare.html", "Daero-compare", args.check)
    package("Daero-sprint.html", "Daero-sprint", args.check)
    package("Daero-purpose.html", "Daero-purpose", args.check)
    package("Daero-models.html", "Daero-models", args.check)
    package("Daero-math.html", "Daero-math", args.check)
    package("Daero-math-results.html", "Daero-math-results", args.check)
    package("Daero-fields.html", "Daero-fields", args.check)
    package("Daero-records.html", "Daero-records", args.check)
