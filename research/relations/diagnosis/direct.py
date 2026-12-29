"""Make the ablation in a disposable copy. Do not change the actual lab."""

import hashlib
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import build  # isort: skip


def make(destination: Path):
    build.DIST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ablation-", dir=build.DIST) as name:
        stage = Path(name)
        build.stage(stage)
        build.change(
            stage / "research/relations/bridge.js",
            "return result ?? prior(text, base)",
            "return result",
        )
        subprocess.run(["node", "scripts/build.js", "--flow"], cwd=stage, check=True)
        raw = (stage / "dist/Daero-flow.html").read_bytes()
        with destination.open("xb") as f:
            f.write(raw)
        print(hashlib.sha256(raw).hexdigest(), destination.name)


if __name__ == "__main__":
    make(Path(sys.argv[1]))
