"""Keep only the post-quantization validation scores, indexed by model SHA-256."""

import gzip
import hashlib
import json
import sys
from pathlib import Path


def collect(sources):
    refs = {}
    for source in sources:
        for n in [1024, 8192]:
            report = json.loads((source / f"fit-{n}.json").read_bytes())
            for run in report["runs"]:
                stem = "{kind}-{n}-{seed}".format_map(run)
                model = (source / (stem + ".json")).read_bytes()
                key = hashlib.sha256(model).hexdigest()
                assert key == run["modelSha256"] and key not in refs
                scores = json.loads((source / (stem + ".test.json")).read_bytes())
                assert len(scores) == 256 and all(len(row) in (2, 5) for row in scores)
                refs[key] = scores
    assert len(refs) == 24
    return refs


if __name__ == "__main__":
    initial, aligned, output = map(Path, sys.argv[1:])
    data = json.dumps(
        collect([initial, aligned]),
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    ).encode()
    with (
        output.open("xb") as stream,
        gzip.GzipFile(filename="", mode="wb", fileobj=stream, mtime=0) as packed,
    ):
        packed.write(data)
