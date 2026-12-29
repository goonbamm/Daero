"""Import the adjacent research modules from the standalone CLI scripts."""

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CONTEXT = HERE.parent / "context"
sys.path.insert(0, str(CONTEXT))
sys.path.insert(0, str(HERE.parent))
import common  # also makes the original acoustic scripts available

assert common.HERE == HERE.parent
