"""Disjoint human read-speech negatives. No request accuracy is inferred from them."""

import argparse
from pathlib import Path

from paths import HERE

# isort: split
from consensus import HEAD, Consensus
from negatives import run

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=HERE.name)
    for arg in ("zipformer", "input", "out"):
        p.add_argument(arg, type=Path)
    p.add_argument("--longer", action="store_true", help="Separate 12–14 s cohort")
    a = p.parse_args()
    a.offset = 0 if a.longer else 128
    a.head = a.previous = HEAD
    if a.out.exists():
        raise FileExistsError("Use a fresh path")
    run(a, profile=Consensus(), count=19 if a.longer else 45, longer=a.longer)
