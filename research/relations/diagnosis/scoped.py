"""Run the argument audit against an isolated one-line compiler correction."""

import hashlib
import shutil
import subprocess
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
DIGEST = "65f50859170358f5d1fd5ee02e81d696d47f9c0615560cfd921010ef87bfb3d5"


def run():
    compiler = HERE.parent / "lower.js"
    assert hashlib.sha256(compiler.read_bytes()).hexdigest() == DIGEST
    with tempfile.TemporaryDirectory(prefix="daero-scope-") as tmp:
        stage = Path(tmp)
        nested = stage / "research/relations"
        nested.mkdir(parents=True)
        for name in ("lower.js", "codec.js", "scalars.js"):
            shutil.copyfile(HERE.parent / name, nested / name)
        shutil.copyfile(ROOT / "package.json", stage / "package.json")
        (stage / "public").symlink_to(ROOT / "public", target_is_directory=True)
        subprocess.run(
            ["git", "apply", "--no-index", "--directory=.", str(HERE / "scope.patch")],
            cwd=stage,
            check=True,
        )
        module = nested / "lower.js"
        assert module.read_text() == compiler.read_text().replace(
            "    if (scope?.cols.includes(x))",
            "    if (scope != null) ref(scope)\n    if (scope?.cols.includes(x))",
        )
        subprocess.run(
            ["node", HERE / "edges.mjs", "--compare", module.as_uri()],
            cwd=ROOT,
            check=True,
        )
    assert hashlib.sha256(compiler.read_bytes()).hexdigest() == DIGEST


if __name__ == "__main__":
    run()
