import json
import sys

from data import HERE, record, training


def emit(g):
    print(json.dumps(g, ensure_ascii=False, separators=(",", ":")))


if sys.argv[1] == "pilot":
    for r in json.loads((HERE / "pilot.json").read_text()):
        emit(record(r["unit"], r["op"], int(r["scope"] == "group")))
else:
    for text, g in training(sys.argv[1], int(sys.argv[2])):
        emit(g)
