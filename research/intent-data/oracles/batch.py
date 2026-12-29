"""No access to the JS references, rankings, generated output or VM internals."""

import json
import re
import sys
from importlib import import_module

if __name__ == "__main__":
    group = sys.argv[1]
    if not re.fullmatch(r"[a-z][a-z_0-9]*", group):
        raise ValueError(group)
    solve = import_module(group).answer
    requests = json.loads(sys.stdin.buffer.readline())
    print(
        json.dumps(
            [solve(*query) for query in requests], allow_nan=False, ensure_ascii=False
        )
    )
