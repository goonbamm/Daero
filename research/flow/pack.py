"""Pin the offline download to the pre-authorship HTML."""

import hashlib
import zipfile
from pathlib import Path

folder = Path(__file__).resolve().parent
for line in (folder / "frozen.sha256").read_text().splitlines():
    digest, name = line.split()
    assert hashlib.sha256(Path(name).read_bytes()).hexdigest() == digest
src = Path("dist/Daero-flow.html")
out = folder / "Daero-flow.zip"
info = zipfile.ZipInfo(src.name)
info.create_system = 3
info.external_attr = 0o100644 << 16
with zipfile.ZipFile(out, "w") as z:
    z.writestr(
        info, src.read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9
    )
with zipfile.ZipFile(out) as z:
    assert z.testzip() is None and z.read(info.filename) == src.read_bytes()
