"""Build a reproducible research download. Leave the stable ZIP untouched."""
from pathlib import Path
import zipfile
import hashlib
src = Path('dist/Daero-tiny.html').read_bytes()
assert hashlib.sha256(src).hexdigest() == '0d625787db42bbc40fca2418be16bb4bdacc4391a70fc3a6e775151b41b69ce7'
info = zipfile.ZipInfo('Daero-tiny.html')
info.create_system = 3
info.external_attr = 0o100644 << 16
out = Path(__file__).with_name('Daero-tiny.zip')
with zipfile.ZipFile(out,'w') as z:
    z.writestr(info,src,compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
with zipfile.ZipFile(out) as z:
    assert z.read(info.filename) == src
