"""Recompute every nonempty prefix of the Korean prompt fixtures.

Usage: python3 research/probe/gold_check.py path/to/records.jsonl path/to/pairs.jsonl
"""

import argparse
import json
import math
from collections import Counter
from itertools import groupby, takewhile
from pathlib import Path
from statistics import mean


def parking_blocks(minutes):
    return math.ceil(max(0, minutes - 30) / 10)


def answer(task, rows):
    """Task rules transcribed from the prompts. Each call starts from scratch."""
    values = [row[0] for row in rows]
    if task in ("R01", "P01"):
        return sum(values)
    if task == "R02":
        return sum(not paid for _, paid in rows)
    if task in ("R03", "P06"):
        return min(values)
    if task == "R04":
        return [menu for menu, utensils in rows if utensils]
    if task in ("R05", "P05"):
        return sum(price * count for price, count in rows)
    if task == "R06":
        scores = [score for score, practice in rows if not practice]
        return mean(scores) if scores else 0
    if task == "R07":
        return len(set(values))
    if task == "R08":
        return [[name, votes] for name, votes in Counter(values).items()]
    if task == "R09":
        stock = Counter()
        for item, amount, outgoing in rows:
            stock[item] += -amount if outgoing else amount
        return [[item, balance] for item, balance in stock.items()]
    if task == "R10":
        return sum(values[-3:])
    if task == "R11":
        runs = groupby(values, key=lambda minutes: minutes >= 30)
        return max((len(list(run)) for qualifies, run in runs if qualifies), default=0)
    if task == "R12":
        # Updating a dict key preserves its first insertion position.
        return [name for name, returned in dict(rows).items() if not returned]
    if task == "R13":
        return sum(500 * parking_blocks(minutes) for minutes in values)
    if task == "R14":
        best = {}
        for name, score in rows:
            best[name] = max(best.get(name, score), score)
        # The supplied names consist of precomposed Hangul syllables.
        leaders = sorted(best, key=lambda name: (-best[name], name))[:3]
        return [[name, best[name]] for name in leaders]
    if task == "R15":
        cups = Counter()
        for member, count in rows:
            cups[member] += count
        return sum(total // 5 for total in cups.values())
    if task == "R16":
        bookings = {}
        for room, size, cancelled in rows:
            if cancelled:
                bookings.pop(room, None)
            else:
                bookings[room] = size
        return sorted(room for room, size in bookings.items() if size >= 4)
    if task == "P02":
        return max(0, 240 - sum(values))
    if task == "P03":
        return [item for item, purchased in rows if not purchased]
    if task == "P04":
        return sum(steps >= 8000 for steps in values)
    if task == "P07":
        sold = [[name, price] for name, price, done in rows if done]
        return sorted(sold, key=lambda row: -row[1])
    if task == "P08":
        hours = Counter()
        for name, duration in rows:
            hours[name] += duration
        return [[name, hours[name]] for name in sorted(hours, key=lambda n: -hours[n])]
    if task == "P09":
        return sum(takewhile(bool, reversed(values)))
    if task == "P10":
        return list(dict.fromkeys(name for name, arrived in rows if arrived))
    if task == "P11":
        return mean(values[-3:])
    if task == "P12":
        return sum(parking_blocks(m) * (500 if compact else 1000) for m, compact in rows)
    raise ValueError(f"Unknown task {task}")


def numeric(value):
    return type(value) is int or (type(value) is float and math.isfinite(value))


def matches(actual, reference):
    if numeric(reference):
        if type(reference) is int and type(actual) is int:
            return actual == reference
        return numeric(actual) and math.isclose(actual, reference, rel_tol=0, abs_tol=1e-9)
    if isinstance(reference, list):
        return (isinstance(actual, list) and len(actual) == len(reference)
                and all(matches(a, r) for a, r in zip(actual, reference)))
    return type(actual) is type(reference) and actual == reference


def read_prompts(path, ids):
    prompts = {}
    with path.open(encoding="utf-8") as stream:
        for line_no, line in enumerate(stream, 1):
            prompt = json.loads(line)
            key = prompt["id"]
            if key not in ids or key in prompts:
                raise ValueError(f"{path}:{line_no}: unexpected or duplicate ID {key}")
            prompts[key] = prompt
    missing = ids - prompts.keys()
    if missing:
        raise ValueError(f"{path}: missing {sorted(missing)}")
    return prompts


def check(prompt):
    key = prompt["id"]
    task = key[:3]
    rows, expected = prompt["rows"], prompt["expected"]
    if not rows or len(rows) != len(expected):
        raise ValueError(f"{key}: found {len(rows)} inputs and {len(expected)} answers")
    validators = {
        "num": numeric,
        "text": lambda v: type(v) is str,
        "check": lambda v: type(v) is bool,
    }
    checks = [validators[kind] for kind, _ in prompt["fields"]]
    for i, row in enumerate(rows, 1):
        if len(row) != len(checks) or not all(test(v) for test, v in zip(checks, row)):
            raise ValueError(f"{key} row {i}: invalid input {row!r}")
        result = answer(task, rows[:i])
        stored = expected[i - 1]
        if not matches(stored, result):
            raise ValueError(f"{key} prefix {i}: stored {stored!r}, computed {result!r}")
    if task in {"R08", "R09", "R14", "P07", "P08"}:
        output = "table"
    elif task in {"R04", "R12", "R16", "P03", "P10"}:
        output = "list"
    else:
        output = "show"
    if prompt["output"] != output:
        raise ValueError(f"{key}: expected output mode {output}")
    return len(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("records", type=Path)
    parser.add_argument("pairs", type=Path)
    args = parser.parse_args()
    families = [f"P{i:02}" for i in range(1, 13)]
    records = read_prompts(args.records, {f"R{i:02}" for i in range(1, 17)})
    pairs = read_prompts(args.pairs, {f + v for f in families for v in "abc"})
    for family in families:
        variants = [pairs[family + v] for v in "abc"]
        if any(p["family"] != family for p in variants) or len({p["text"] for p in variants}) != 3:
            raise ValueError(f"{family}: expected three distinct paraphrases in this family")
        for field in ("fields", "output", "rows", "expected"):
            if any(not matches(p[field], variants[0][field]) for p in variants[1:]):
                raise ValueError(f"{family}: variants disagree on {field}")
    for name, prompts in (("records", records), ("pairs", pairs)):
        count = sum(check(prompt) for prompt in prompts.values())
        print(f"{name}: {len(prompts)} prompts, {count} prefixes passed")
    print(f"{len(families)} triples passed: identical fields, output modes, rows and answers")


if __name__ == "__main__":
    main()
