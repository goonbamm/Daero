"""Check the Daero research archives on a clean checkout. Python 3.12 + Node 24.

No npm install, model download, inference, training, browser or account needed.
Checks are deliberately read-only. Use the linked study instructions for a new
browser replay or measurements on another machine.
"""

import argparse
import os
import subprocess
import sys
from pathlib import Path

RESEARCH = Path(__file__).resolve().parent
ROOT = RESEARCH.parent
TWO = Path("research/comparison/six")
THREE = Path("research/comparison/transfer")
PYTHON = sys.executable


def run(label, *args):
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}
    task = subprocess.run(args, cwd=ROOT, capture_output=True, check=False, env=env)
    if task.returncode:
        print(label, "failed", file=sys.stderr)
        sys.stderr.buffer.write(task.stdout + task.stderr)
        raise SystemExit(task.returncode)
    print("✓", label, flush=True)
    return task.stdout


def comparison():
    run(
        "336 primary and small-model answers, audits, README tables",
        PYTHON,
        TWO / "report.py",
        "--check",
    )
    run(
        "Two-input label sensitivity and time bounds", "node", TWO / "labels.mjs", "two"
    )
    run(
        "Paired three-input trials, observations and portability",
        PYTHON,
        THREE / "tables.py",
        "--check",
    )
    run(
        "Three-input label sensitivity and time bounds",
        "node",
        TWO / "labels.mjs",
        "three",
    )
    run("Offline viewer data and license", PYTHON, TWO / "view/build.py", "--check")
    arithmetic = TWO.parent / "equivalence"
    run("Exact-arithmetic controls", PYTHON, arithmetic / "test_identity.py")
    run(
        "305 display expressions and 3,138 browser readings",
        PYTHON,
        arithmetic / "tables.py",
        "--check",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=("comparison",))
    parser.parse_args()
    if not __debug__ or os.environ.get("PYTHONOPTIMIZE"):
        parser.error("Enable Python assertions")
    comparison()
    print("Archived results verified. No new measurements were made.")
