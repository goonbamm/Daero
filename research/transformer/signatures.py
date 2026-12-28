"""Conservative comparison with all targets supplied to either training stage."""

import json
from collections import Counter
import re
from itertools import chain
from pathlib import Path
import sys
from corpus import held, examples
from context import contextual


def unpack(y):
    mode, *tail = y
    fields = []
    while tail and str(tail[0]).split(":")[0] in ("N", "T", "D", "H"):
        field = tail.pop(0)
        fields.append(field[0])
        if ":" not in field:
            del tail[:2]
    ops = []
    while tail:
        op = tail.pop(0)
        idx = None
        if tail and tail[0] in ("I0", "I1"):
            idx = int(tail.pop(0)[1])
            assert idx < len(fields)
        if tail and isinstance(tail[0], int):
            assert op in ("GE", "LE", "LIMIT", "TARGET")
            tail.pop(0)
        ops.append(("CONST" if op in ("ONE", "HUNDRED") else op, idx))
    return mode, fields, ops


def signatures(mode, fields, ops):
    # Canonical field roles. Even permuting inputs together with their
    # references doesn't create a new graph. Identical operators may be
    # collapsed by the coarser logic key. No novelty from chart-only changes.
    ops = [(op, i) for op, i in ops if op != "CHART"]
    if (
        mode == "LOG"
        and any(x == "GROUP" for x, i in ops)
        and not any(
            x in ("SUM", "MEAN", "MIN", "MAX", "COUNT", "DELTA", "DISTINCT")
            for x, i in ops
        )
    ):
        ops.append(("COUNT", None))
    role = [[] for _ in fields]
    for position, (op, i) in enumerate(ops):
        if i is not None:
            role[i].append(op + str(position) if mode == "CALC" else op)
    structure = [
        mode,
        sorted((k, sorted(r)) for k, r in zip(fields, role)),
        [op for op, i in ops]
        if mode == "CALC"
        else sorted(op for op, i in ops if i is None),
    ]
    logic = [
        mode,
        sorted(set(op for op, i in ops if op not in ("REF", "CONST", "SHOW"))),
    ]
    return tuple(json.dumps(x, separators=(",", ":")) for x in [structure, logic])


def normalize(text):
    return re.sub("[^가-힣a-z0-9]", "", text.lower())


def main():
    structures, logics = Counter(), Counter()
    train = set()
    rejected = 0
    for text, y in chain(examples(), contextual()):
        assert not held(y)
        train.add(normalize(text))
        if not y:
            rejected += 1
            continue
        shape, logic = signatures(*unpack(y))
        structures[shape] += 1
        logics[logic] += 1
    print(
        len(train),
        "distinct normalized prompts,",
        rejected,
        "negative pairs,",
        len(structures),
        "structures,",
        len(logics),
        "logic signatures",
        file=sys.stderr,
    )
    out = []
    kinds = {"text": "T", "num": "N", "date": "D", "time": "H"}
    for path in sys.argv[1:]:
        for r in json.loads(Path(path).read_text()):
            rec = dict(
                id=r.get("id", r.get("pair")), overlap=normalize(r["text"]) in train
            )
            ir = r.get("ir")
            if ir:
                shape, logic = signatures(
                    ir["mode"],
                    [kinds[f["kind"]] for f in ir["fields"]],
                    [(op["op"], op.get("index")) for op in ir["ops"]],
                )
                rec.update(
                    shape=json.loads(shape),
                    logic=json.loads(logic),
                    structureMatches=structures[shape],
                    logicMatches=logics[logic],
                    novel=not structures[shape] and not logics[logic],
                )
            out.append(rec)
    print(json.dumps(out, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
