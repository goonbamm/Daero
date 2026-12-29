"""Independent batch answers for the two Korean goals of each pilot case.

Each call starts from the full event history. Keys retain their order of first
appearance, including when a later row replaces an earlier answer.
"""


def answer(key, side, rows):
    """Return a scalar, a list of keys, or rows of [key, value]."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    if key == "D04":
        if side == 0:
            return sum(1 for (score,) in rows if score >= 20)
        return sum(1 for (score,) in rows if score > 20)

    if key == "D06":
        availability = {day: (me, friend) for day, me, friend in rows}
        qualifies = all if side == 0 else any
        return [day for day, pair in availability.items() if qualifies(pair)]

    if key == "D08":
        waits = dict(rows)
        if not waits:
            return []
        extreme = min(waits.values()) if side == 0 else max(waits.values())
        return [room for room, minutes in waits.items() if minutes == extreme]

    if key == "D03" and side == 0:
        return sum(cost for film, cost in rows)

    groups = {}
    for name, value in rows:
        groups.setdefault(name, []).append(value)

    if key == "D01":
        return [
            [shop, sum(counts) if side == 0 else counts[-1]]
            for shop, counts in groups.items()
        ]

    if key == "D02":
        return [
            [store, max(readings) if side == 0 else readings[-1]]
            for store, readings in groups.items()
        ]

    if key == "D03":
        return [[film, sum(costs)] for film, costs in groups.items()]

    if key == "D05":
        if side == 0:
            return [
                [person, sum(min(fare, 10_000) for fare in fares)]
                for person, fares in groups.items()
            ]
        return [[person, min(sum(fares), 10_000)] for person, fares in groups.items()]

    if key == "D07":
        paid = {person: sum(payments) for person, payments in groups.items()}
        if side == 0:
            return [[person, amount] for person, amount in paid.items()]
        if not paid:
            return []
        # Everyone recorded counts once, even with a zero or negative total.
        # Subtract before division to preserve exact integer differences.
        count = len(paid)
        total = sum(paid.values())
        return [
            [person, (amount * count - total) / count]
            for person, amount in paid.items()
        ]

    raise KeyError(key)
