"""Local imports for this experiment, independent of the current directory."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PRIOR = ROOT.parent / "agreement"
sys.path.insert(0, str(PRIOR))
from paths import CONTEXT

assert CONTEXT.parent == ROOT.parent
