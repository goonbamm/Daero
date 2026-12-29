"""Add a one-use diagnostic function to a throwaway copy, never the lab."""

import hashlib
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
import build  # isort: skip

HOOK = """
// Independent, empty catalog. No current request, session or UI reference.
globalThis.daeroProbe = () => {
  const sample = '마당에 있는 나무 높이를 모아 보고 싶어'
  const isolated = createBook({})
  const answer = isolated.planner(sample, Object.freeze([]))
  delete globalThis.daeroProbe
  return [sample, !!answer]
}
"""


def make(destination):
    build.DIST.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="first-use-", dir=build.DIST) as name:
        stage = Path(name)
        build.stage(stage)
        marker = "const ordinaryBook = createBook({"
        build.change(stage / "public/app.js", marker, HOOK + marker)
        subprocess.run(["node", "scripts/build.js", "--flow"], cwd=stage, check=True)
        raw = (stage / "dist/Daero-flow.html").read_bytes()
        with destination.open("xb") as f:
            f.write(raw)
        print(hashlib.sha256(raw).hexdigest(), destination.name)


if __name__ == "__main__":
    make(Path(sys.argv[1]))
