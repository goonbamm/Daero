"""Recompute R01–R16 independently for every nonempty prefix. Run with a JSONL path."""

import json
import sys
from collections import Counter
from itertools import takewhile
from statistics import mean


def solve(q, rows):
    x = [row[0] for row in rows]
    if q == "R01":
        return sum(x)
    if q == "R02":
        return x.count(True)
    if q == "R03":
        return min(x)
    if q == "R04":
        return set(x)
    if q == "R05":
        return sum(price * n for price, n in rows)
    if q == "R06":
        return sum(t >= 38 for t in x)
    if q == "R07":
        return {p: sum(a for name, a in rows if p == name) for p in set(x)}
    if q == "R08":
        return {p for p, n in Counter(x).items() if n >= 3}
    if q == "R09":
        return sum(amount for amount, boss in rows if not boss)
    if q == "R10":
        stock = Counter()
        for item, n, incoming in rows:
            stock[item] += n if incoming else -n
        return dict(stock)
    if q == "R11":
        return mean(x[-3:])
    if q == "R12":
        return sum(1 for _ in takewhile(lambda minutes: minutes >= 30, reversed(x)))
    if q == "R13":
        return dict(rows)
    if q == "R14":
        return {p for p, age, sat in rows if sat and 16 <= age <= 19}
    if q == "R15":
        votes = Counter(x)
        return {title for title, n in votes.items() if n == max(votes.values())}
    if q == "R16":
        return sum(100 * min(n, 10) + 70 * max(0, n - 10) + 1500 * bound
                   for n, bound in rows)
    raise ValueError(q)


def matches(kind, gold, ref):
    if kind == "show":
        return type(ref) in (int, float) and ref == gold
    if not isinstance(ref, list) or len(ref) != len(gold):
        return False
    if kind == "list":
        return all(isinstance(s, str) for s in ref) and set(ref) == gold
    return all(isinstance(pair, list) and len(pair) == 2 and isinstance(pair[0], str)
               and type(pair[1]) in (int, float) for pair in ref) and dict(ref) == gold


def check(path):
    ids, checks, errors = Counter(), Counter(), []
    with open(path, encoding="utf-8") as f:
        for rec in map(json.loads, f):
            q, rows, refs = rec["id"], rec["rows"], rec["expected"]
            ids[q] += 1
            if not rows or len(refs) != len(rows):
                errors.append(f"{q} has {len(rows)} rows and {len(refs)} references")
            for i in range(1, len(rows) + 1):
                result = solve(q, rows[:i])
                kind = {dict: "table", set: "list"}.get(type(result), "show")
                checks[kind] += 1
                ref = refs[i - 1] if i <= len(refs) else None
                if rec["output"] != kind or not matches(kind, result, ref):
                    errors.append(f"{q} prefix {i} computed {kind} {result!r}, "
                                  f"reference {rec['output']} {ref!r}")
    if ids != Counter(f"R{i:02d}" for i in range(1, 17)):
        errors.append(f"Expected one record per ID R01–R16, saw {dict(ids)}")
    for error in errors:
        print(error)
    print(f"records={sum(ids.values())} prefixes={sum(checks.values())} "
          f"by_output={dict(checks)} discrepancies={len(errors)}")
    return int(bool(errors))


if __name__ == "__main__":
    sys.exit(check(sys.argv[1]))
