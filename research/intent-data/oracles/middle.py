"""Batch calculations for the Korean goals D09–D24."""

from datetime import date, timedelta
from fractions import Fraction


def _latest(rows):
    return {name: fields for name, *fields in rows}


def _minutes(clock):
    hour, minute = map(int, clock.split(":"))
    return hour * 60 + minute


def _days_in_schedule(start, end, weekends):
    first = date.fromisoformat(start)
    days = (date.fromisoformat(end) - first).days + 1
    weeks, extra = divmod(max(0, days), 7)
    weekend_days = 2 * weeks + sum(
        (first.weekday() + offset) % 7 >= 5 for offset in range(extra)
    )
    return weekend_days if weekends else max(0, days) - weekend_days


def answer(key, side, rows):
    """Recompute from all events, preserving duplicates unless a goal replaces them."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    if key == "D09":
        result = []
        for team, (start, end) in _latest(rows).items():
            nights = (date.fromisoformat(end) - date.fromisoformat(start)).days
            result.append([team, nights + 1 if side == 0 else nights])
        return result

    if key == "D10":
        result = []
        for jar, (made, days) in _latest(rows).items():
            offset = days - 1 if side == 0 else days
            last_day = date.fromisoformat(made) + timedelta(days=offset)
            result.append([jar, last_day.isoformat()])
        return result

    if key == "D11":
        minutes = [(_minutes(end) - _minutes(start)) % 1440 for _, start, end in rows]
        if side == 0 and minutes:
            return sum(minutes) / len(minutes)
        return sum(minutes)

    if key == "D12":
        return [
            [venue, _days_in_schedule(start, end, weekends=side == 1)]
            for venue, (start, end) in _latest(rows).items()
        ]

    if key == "D15":
        sales = sum(n * price for _, n, price, returned in rows if not returned)
        if side == 0:
            return sales
        refunds = sum(n * price for _, n, price, returned in rows if returned)
        return sales - refunds

    if key == "D16":
        return [
            item
            for item, (received, checked) in _latest(rows).items()
            if received and checked == bool(side)
        ]

    if key == "D17":
        sessions = _latest(rows)
        if not sessions:
            return 0
        if side == 0:
            rates = [Fraction(yes) / attendees for attendees, yes in sessions.values()]
            return float(sum(rates) * 100 / len(rates))
        total = sum(n for n, _ in sessions.values())
        votes = sum(yes for _, yes in sessions.values())
        return 100 * votes / total

    if key == "D19":
        if side == 0:
            return [[design, n // 10] for design, (n,) in _latest(rows).items()]
        return [[design, -(-n // 10)] for design, (n,) in _latest(rows).items()]

    if key == "D20":
        if not rows:
            return []
        dates = [day for mountain, day in rows]
        target = max(dates) if side == 0 else min(dates)
        return [mountain for mountain, day in rows if day == target]

    if key == "D21":
        large_groups = [n for _, n in rows if n > 5]
        return len(large_groups) if side == 0 else sum(large_groups)

    if key == "D22":
        films = _latest(rows)
        short = {name: votes for name, (length, votes) in films.items() if length <= 30}
        if not short:
            return []
        if side == 0:
            best = max(short.values())
        else:
            best = max(votes for _, votes in films.values())
        return [title for title, votes in short.items() if votes == best]

    if key == "D23":
        violates = any if side == 0 else all
        return [
            bag
            for bag, (weight, length) in _latest(rows).items()
            if violates((weight > 7, length > 55))
        ]

    groups = {}
    for name, *fields in rows:
        groups.setdefault(name, []).append(fields)

    result = []
    for name, events in groups.items():
        if key == "D13":
            payments = sum(amount for amount, fee in events)
            materials = sum(fee for amount, fee in events)
            value = payments - materials if side == 0 else payments + materials
        elif key == "D14":
            amounts = [amount for (amount,) in events]
            if side == 0:
                amounts = [amount for amount in amounts if amount >= 5_000]
            value = sum(amounts)
            if value < 5_000:
                continue
        elif key == "D18":
            balance = sum(stock - sold for stock, sold in events)
            value = balance if side == 0 else max(0, balance)
        elif key == "D24":
            deficits = [n - got for n, got in events if n > got]
            value = len(deficits) if side == 0 else sum(deficits)
        else:
            raise KeyError(key)
        result.append([name, value])
    return result
