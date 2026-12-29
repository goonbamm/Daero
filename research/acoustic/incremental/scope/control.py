"""The next 64 untested FLEURS clips over 12 s and at most 14 s."""

import argparse
import json
from pathlib import Path

from adjacent import PRIOR

# isort: split
from agreement.consensus import HEAD, Consensus
from negatives import run
from scope.scope_model import Scope

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for field in ("zipformer", "input", "out"):
        p.add_argument(field, type=Path)
    a = p.parse_args()
    a.offset = 19
    a.previous = None
    a.head = HEAD
    if a.out.exists():
        raise FileExistsError(a.out)
    run(a, profile=Scope(), previous_profile=Consensus(), count=64, longer=True)
    seen = {
        r["clip"]
        for r in json.loads((PRIOR / "results/longer.json").read_text())["rows"]
    }
    cases = json.loads(a.out.read_text())["rows"]
    assert len(seen) == 19 and len(cases) == 64
    assert all(r["clip"] not in seen and 12000 < r["ms"] <= 14000 for r in cases)
