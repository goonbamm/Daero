"""Build a reproducible research download. Leave the stable ZIP untouched."""

from pathlib import Path
import zipfile
import hashlib

src = Path("dist/Daero-graph.html").read_bytes()
assert (
    hashlib.sha256(src).hexdigest()
    == "805f22cca37fea1030b3c8ede56428273b1a585e050bf1b92091ed9fa64dc556"
)
info = zipfile.ZipInfo("Daero-graph.html")
info.create_system = 3
info.external_attr = 0o100644 << 16
out = Path(__file__).with_name("Daero-graph.zip")
with zipfile.ZipFile(out, "w") as z:
    z.writestr(info, src, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
with zipfile.ZipFile(out) as z:
    assert z.read(info.filename) == src
