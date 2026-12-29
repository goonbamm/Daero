"""Independent calculations for nonempty histories from the sixteen original requests.

Unless a contract specifies an order, a key keeps its first position on update.
Only the result data is returned. For b17 an empty table means insufficient space.
"""

import re
from collections import Counter
from datetime import date


def links(rows):
    """Return the current assignment of each absence, even outside the queried month."""
    latest = {
        number: (missed, planned, done) for number, missed, planned, done, _ in rows
    }
    return [
        [number, missed, planned, "완료" if done else "대기"]
        for number, (missed, planned, done) in latest.items()
    ]


def solve(key, rows):
    """Evaluate an ordered, nonempty sequence of submissions without modifying it."""
    last = rows[-1]

    if key == "a01":
        as_of = date.fromisoformat(last[2])
        stored = {food: date.fromisoformat(day) for food, day, _ in rows}
        return [[food, (as_of - day).days] for food, day in stored.items()]

    if key == "a06":
        return [list(last)]

    if key == "a07":
        totals = Counter()
        for day, minutes in rows:
            totals[day] += minutes
        return [[day, minutes / 60] for day, minutes in totals.items()]

    if key == "a10":
        first, second = last
        return max(0, first - second)

    if key == "b16":
        loans = {item: (borrower, returned) for item, borrower, returned in rows}
        return [
            [item, borrower]
            for item, (borrower, returned) in loans.items()
            if not returned
        ]

    if key == "b17":
        span, gap = last[:2]
        used = sum(row[3] for row in rows) + (len(rows) - 1) * gap
        if used > span:
            return []
        left = (span - used) / 2
        positions = []
        for number, (_, _, letter, width) in enumerate(rows, 1):
            positions.append([number, letter, left])
            left += width + gap
        return positions

    if key == "b25":
        sections = {
            (bank, section): (bag, closed) for bank, section, bag, closed in rows
        }
        return [
            [bank, section, "건너뜀" if closed else "청소함", bag]
            for (bank, section), (bag, closed) in sections.items()
        ]

    if key == "b32":
        liters, fill, wait, showers, days = last
        return liters * wait * showers * days / fill

    if key == "c07":
        return [task for task, resolved in dict(rows).items() if not resolved]

    if key == "c11":
        month = last[4][:7]
        return sum(
            missed[:7] == month and state == "대기"
            for _, missed, _, state in links(rows)
        )

    if key == "c18":
        price, grams, bulk_price, bulk_grams = last
        return [
            ["2+1", 200 * price / (3 * grams), 2 * price],
            ["대용량", 100 * bulk_price / bulk_grams, bulk_price],
        ]

    if key == "c27":
        books = {
            (series, edition, volume): out for series, edition, volume, out in rows
        }
        return [[*book, "대여 중" if out else "보관 중"] for book, out in books.items()]

    if key == "d01":
        jobs = {(garment, task): finished for garment, task, finished in rows}
        return [list(job) for job, finished in jobs.items() if not finished]

    if key == "d02":
        # A byte represents one minute of this week. Marking it twice has no effect.
        day = 24 * 60
        week = bytearray(7 * day)

        def minute(clock):
            hours, minutes = map(int, clock.split(":"))
            return 60 * hours + minutes

        def label(t):
            if t == len(week):
                return "다음 월 00:00"
            index, within_day = divmod(t, day)
            hour, minutes = divmod(within_day, 60)
            return f"{'월화수목금토일'[index]} {hour:02}:{minutes:02}"

        for weekday, start, finish, sleep in rows:
            begin = (weekday - 1) * day + minute(start)
            work = (minute(finish) - minute(start)) % day
            end = begin + work + 60 * sleep
            lo, hi = max(0, begin), min(len(week), end)
            if hi > lo:
                week[lo:hi] = b"\x01" * (hi - lo)
        return [
            [label(run.start()), label(run.end())]
            for run in re.finditer(b"\x00+", week)
        ]

    if key == "d03":
        destination = last[3]
        tools = {name: (place, quantity) for name, place, quantity, _ in rows}
        return [
            [name, place, quantity]
            for name, (place, quantity) in tools.items()
            if place != destination
        ]

    if key == "d07":
        marks = []
        for i, (h, m, s, hh, mm, ss) in enumerate(rows, 1):
            elapsed = (3600 * (hh - h) + 60 * (mm - m) + ss - s) % 86400
            marks.append([i, *divmod(elapsed, 60)])
        return marks

    raise KeyError(key)


if __name__ == "__main__":
    import json
    import sys

    out = []
    for key, rows in json.load(sys.stdin):
        answer = solve(key, rows)
        result = {"value": answer}
        if key == "c11":
            result["links"] = links(rows)
        if key == "b17":
            result["warning"] = len(answer) == 0
        out.append(result)
    print(json.dumps(out, allow_nan=False, ensure_ascii=False))
