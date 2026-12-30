"""Independent, prefix-by-prefix reference computations for R01 through R16.
Usage: python3 gold_check.py PATH/records.jsonl
"""
import json
import sys
from collections import Counter
from fractions import Fraction
from itertools import combinations, groupby
from math import floor


def compute(key, rows):
    if key == "R01":
        return 7 - sum(paid for paid, free in rows) % 7

    if key == "R02":
        latest = {item: (i, lent) for i, (item, lent) in enumerate(rows)}
        return [item for i, (item, _) in reversed(list(enumerate(rows)))
                if latest[item] == (i, True)]

    if key == "R03":
        return max((len(list(group)) for dry, group in groupby(
            rows, key=lambda row: row[0] < 3) if dry), default=0)

    if key == "R04":
        names = dict.fromkeys(name for name, _, _ in rows)
        return [[name, sum(amount for who, amount, private in rows
                           if who == name and not private)] for name in names]

    if key == "R05":
        times = sorted(t for t, in rows[-5:])
        if len(times) >= 3:
            times = times[1:-1]
        return sum(times) // len(times)

    if key == "R06":
        high = {name: max(s for who, s in rows if who == name)
                for name, _ in rows}
        winners = [name for name, score in high.items()
                   if sum(s > score for s in high.values()) <= 2]
        return sorted(winners, key=lambda n: (-high[n], rows.index([n, high[n]])))

    if key == "R07":
        costs = []
        for received, price, sold in rows:
            costs.extend([price] * received)
            costs = costs[sold:]
        return sum(costs)

    if key == "R08":
        return len({minute for start, stop in rows for minute in range(start, stop)})

    if key == "R09":
        return [name for name, success in rows if success][-4:]

    if key == "R10":
        return sum(3000 + 400 * ((max(0, grams - 500) + 249) // 250)
                   + 2000 * remote for grams, remote in rows)

    if key == "R11":
        names = dict.fromkeys(name for name, _ in rows)
        total = sum(count for _, count in rows)
        if not total:
            return [[name, 0] for name in names]
        quotas = {name: Fraction(10000 * sum(q for who, q in rows if who == name), total)
                  for name in names}
        shares = {n: floor(v) for n, v in quotas.items()}
        priority = sorted(names, key=lambda n: shares[n] - quotas[n])
        for name in priority[:10000 - sum(shares.values())]:
            shares[name] += 1
        return [[name, shares[name]] for name in names]

    if key == "R12":
        return sum(hour % 24 < 6 or hour % 24 >= 22 for start, end in rows
                   for hour in range(start, end if end > start else end + 24))

    if key == "R13":
        return max((j - i for i, j in combinations(range(len(rows) + 1), 2)
                    if sum(km for km, in rows[i:j]) <= 15), default=0)

    if key == "R14":
        nights = Counter()
        for arrival, duration, guests in rows:
            for day in range(arrival, arrival + duration):
                nights[day] += guests
        return [[d, n - 6] for d, n in sorted(nights.items()) if n > 6]

    if key == "R15":
        return max(sum(score for _, _, score in chosen)
                   for count in range(len(rows) + 1)
                   for chosen in combinations(rows, count)
                   if sum(minutes for _, minutes, _ in chosen) <= 60)

    if key == "R16":
        runs = [next(group) for _, group in groupby(rows, key=lambda r: r[1])]
        return [name for left, (name, height), right in zip(runs, runs[1:], runs[2:])
                if left[1] < height > right[1]]

    raise ValueError(f"Unknown record {key}")


def items(value):
    # Preserve repeated entries, element type and within-row order.
    return Counter(json.dumps(row, ensure_ascii=False) for row in value)


def check(path):
    with open(path, encoding="utf-8") as src:
        records = [json.loads(line) for line in src if line.strip()]
    if sorted(record["id"] for record in records) != [f"R{i:02}" for i in range(1, 17)]:
        raise ValueError("Expected R01–R16 exactly once each")
    total = errors = order_errors = 0
    for record in records:
        key, rows, expected = record["id"], record["rows"], record["expected"]
        if len(rows) != len(expected):
            raise ValueError(f"{key} has inconsistent prefix and result counts")
        before = errors + order_errors
        for end, target in enumerate(expected, 1):
            actual = compute(key, rows[:end])
            total += 1
            if type(actual) is type(target) and actual == target:
                continue
            # Every list/table here explicitly requests an ordering. Diagnose
            # order-only discrepancies separately from content discrepancies.
            if isinstance(actual, list) and isinstance(target, list) and items(actual) == items(target):
                order_errors += 1
                issue = "order"
            else:
                errors += 1
                issue = "content"
            print(f"{key} prefix {end} {issue} mismatch: {actual!r} vs expected {target!r}")
        print(f"{key} {len(rows)} prefixes, {errors + order_errors - before} mismatches")
    print(f"{len(records)} requests, {total} prefixes, {errors} content and "
          f"{order_errors} order-only mismatches")
    if total != 129:
        raise ValueError("Expected 129 prefixes")
    return int(errors + order_errors != 0)


if __name__ == "__main__":
    sys.exit(check(sys.argv[1]))
