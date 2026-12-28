"""Package only a response-equivalent build that met the follow-up gates."""
import hashlib
import json
import zipfile
from pathlib import Path

here = Path(__file__).resolve().parent
for line in (here / "locked.sha256").read_text().splitlines():
    digest, name = line.split()
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest() == digest
assert json.loads((here / "parity.json").read_text())["pass"]
report = json.loads((here.parent / "frame/check.json").read_text())
assert report["pass"]
assert report["builds"][2] == (here / "locked.sha256").read_text().split()[0]
assert any(
    r["build"] == "guarded" and r["captured"] and r["applied"]
    for r in json.loads((here.parent / "frame/guard.json").read_text())
)
src = Path("dist/Daero-guarded.html")
out = here / "Daero-guarded.zip"
info = zipfile.ZipInfo(src.name)
info.create_system = 3
info.external_attr = 0o100644 << 16
with zipfile.ZipFile(out, "w") as z:
    z.writestr(info, src.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None and z.read(info.filename) == src.read_bytes()
