"""Build a reproducible research download. Leave the stable ZIP untouched."""

from pathlib import Path
import zipfile
import hashlib

src = Path("dist/Daero-transformer.html").read_bytes()
assert (
    hashlib.sha256(src).hexdigest()
    == "70afc7daa12c128c30735da493de1f7874b9ab8e24f8505873368d712b5b71cf"
)
info = zipfile.ZipInfo("Daero-transformer.html")
info.create_system = 3
info.external_attr = 0o100644 << 16
out = Path(__file__).with_name("Daero-transformer.zip")
with zipfile.ZipFile(out, "w") as z:
    z.writestr(info, src, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
with zipfile.ZipFile(out) as z:
    assert z.read(info.filename) == src
