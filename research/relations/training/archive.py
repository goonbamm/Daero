"""Reproducible research artifacts. Export only named models and check their hashes."""

import hashlib
import json
import sys
import zipfile
from pathlib import Path


def archive(root, target, fits):
    with zipfile.ZipFile(target, "x") as out:
        for path in fits:
            for run in json.loads(path.read_bytes())["runs"]:
                name = "{kind}-{n}-{seed}.json".format_map(run)
                raw = (root / name).read_bytes()
                assert hashlib.sha256(raw).hexdigest() == run["modelSha256"]
                entry = zipfile.ZipInfo(name)
                entry.external_attr = 0o100644 << 16
                out.writestr(
                    entry, raw, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9
                )


if __name__ == "__main__":
    folder, destination, *reports = map(Path, sys.argv[1:])
    assert reports
    archive(folder, destination, reports)
