"""Recompute Korean prompt answers from each nonempty prefix, using only records.jsonl."""

import argparse
from collections import defaultdict
from decimal import Decimal, ROUND_CEILING
import json
from pathlib import Path


def reference(rid, rows):
    # The column positions follow the named fields in the Korean requests.
    if rid == "R01":
        return sum(km for km, in rows)
    if rid == "R02":
        return sorted({book for book, finished in rows if finished})
    if rid == "R03":
        revenue = defaultdict(int)
        for item, price, quantity in rows:
            revenue[item] += price * quantity
        return [[item, total] for item, total in revenue.items()]
    if rid == "R04":
        return sum(1 for minutes, used_phone in rows if minutes >= 60 and not used_phone)
    if rid == "R05":
        distances = defaultdict(list)
        for student, distance in rows:
            distances[student].append(distance)
        return [[student, max(values)] for student, values in distances.items()]
    if rid == "R06":
        latest = dict(rows)
        return [tool for tool, borrowed in latest.items() if borrowed]
    if rid == "R07":
        trips = [minutes for minutes, remote in rows if not remote]
        return Decimal(sum(trips)) / len(trips) if trips else 0
    if rid == "R08":
        stock = defaultdict(int)
        for color, amount, outgoing in rows:
            stock[color] += -amount if outgoing else amount
        return [[color, amount] for color, amount in stock.items()]
    if rid == "R09":
        scores = defaultdict(int)
        for team, delta in rows:
            scores[team] += delta
        return [team for team, score in scores.items() if score >= 100]
    if rid == "R10":
        best = current = 0
        for ordered, in rows:
            current = 0 if ordered else current + 1
            best = max(best, current)
        return best
    if rid == "R11":
        attendance = defaultdict(int)
        for member, attended in rows:
            attendance[member] += int(attended)
        return [[member, count] for member, count in attendance.items()]
    if rid == "R12":
        total = 0
        for minutes, in rows:
            excess = Decimal(max(minutes - 30, 0))
            total += (excess / 10).to_integral_value(rounding=ROUND_CEILING) * 500
        return total
    if rid == "R13":
        weights = defaultdict(int)
        paid = defaultdict(int)
        for fruit, weight, cost in rows:
            weights[fruit] += weight
            paid[fruit] += cost
        return [[fruit, Decimal(paid[fruit]) / kg] for fruit, kg in weights.items()]
    if rid == "R14":
        return sorted({venue for venue, seats, rate, piano in rows
                       if seats >= 12 and rate <= 50000 and piano})
    if rid == "R15":
        return sum(quantity * max(0, price - (300 if reusable else 0))
                   for price, quantity, reusable in rows)
    if rid == "R16":
        fees = defaultdict(int)
        for member, days, waived in rows:
            fees[member] += 0 if waived else min(2000, 500 * max(0, days - 2))
        return [[member, fee] for member, fee in fees.items()]
    raise ValueError(f"Unknown request {rid}")


def canonical(value):
    # Ignore outer order only. Preserve row order within a pair and multiplicity.
    if isinstance(value, list):
        return sorted(value)
    return value


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("records", type=Path)
    args = cli.parse_args()
    seen = set()
    checked = failures = 0
    with args.records.open(encoding="utf-8") as data:
        for line in data:
            record = json.loads(line, parse_float=Decimal)
            rid = record["id"]
            rows = record["rows"]
            if rid in seen or not rows:
                raise ValueError(f"Repeated or empty request {rid}")
            seen.add(rid)
            types = {"num": (int, Decimal), "text": (str,), "check": (bool,)}
            fields = record["fields"]
            for row in rows:
                if len(row) != len(fields) or any(type(v) not in types[f[0]]
                                                  for v, f in zip(row, fields)):
                    raise ValueError(f"Field mismatch {rid}: {row}")
            answers = [reference(rid, rows[:n]) for n in range(1, len(rows) + 1)]
            expected = record["expected"]
            if len(expected) != len(answers):
                raise ValueError(f"Prefix count mismatch {rid}: {len(expected)} vs {len(answers)}")
            matched = 0
            for n, (calc, gold) in enumerate(zip(answers, expected), 1):
                checked += 1
                if canonical(calc) == canonical(gold):
                    matched += 1
                else:
                    failures += 1
                    print(f"{rid} prefix={n} calculated={calc} expected={gold}")
            print(f"{rid} {matched}/{len(answers)}")
    missing = {f"R{n:02}" for n in range(1, 17)} - seen
    if missing:
        raise ValueError(f"Missing requests: {sorted(missing)}")
    print(f"{len(seen)} requests, {checked} prefixes, {failures} discrepancies")
    return int(failures > 0)


if __name__ == "__main__":
    raise SystemExit(main())
