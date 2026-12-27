"""Package or verify the offline playground using only the standard library."""
import argparse
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "demo" / "Genlet.zip"
ENTRY = "Genlet.html"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    content = (ROOT / "dist" / "index.html").read_bytes()
    if not args.check:
        OUTPUT.parent.mkdir(exist_ok=True)
        # Fixed timestamp and permissions keep the artifact reproducible.
        info = zipfile.ZipInfo(ENTRY, date_time=(1980, 1, 1, 0, 0, 0))
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        with zipfile.ZipFile(OUTPUT, "w") as archive:
            archive.writestr(info, content, zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(OUTPUT) as archive:
        if archive.namelist() != [ENTRY] or archive.read(ENTRY) != content:
            raise SystemExit("Rebuild demo/Genlet.zip with npm run demo")
    print(f"{OUTPUT.name} matches dist/index.html ({len(content):,} bytes)")


if __name__ == "__main__":
    main()
