"""Train a 31,869-parameter acoustic scope check on the existing training split."""

import argparse
from pathlib import Path

from adjacent import ROOT

# isort: split
from guard_train import fit
from splits import rows

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=ROOT.name)
    for field in ("old", "work", "output"):
        p.add_argument(field, type=Path)
    a = p.parse_args()
    if a.output.exists():
        raise FileExistsError(a.output)
    a.seed, a.width, a.aux, a.epochs, a.context = 6583, 40, 2.5, 16, True
    fit(a, dataset=rows())
