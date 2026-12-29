"""Independent batch answers for T033 through T048."""

from fractions import Fraction


def _minutes(clock):
    hours, minutes = map(int, clock.split(":"))
    return 60 * hours + minutes


def _groups(rows):
    groups = {}
    for name, *values in rows:
        groups.setdefault(name, []).append(values)
    return groups


def _receipts(events, side):
    eligible = [total - excluded for total, excluded in events]
    if side == 0:
        return sum(amount // 30_000 for amount in eligible)
    return sum(eligible) // 30_000


def _water(events, side):
    liters = sum(seconds * flow for seconds, flow, reused in events) / 60
    if side == 0:
        liters -= sum(reused for seconds, flow, reused in events)
    return liters


def _meals(events, side):
    gone = sum(given - left for given, left, spilled in events)
    if side == 0:
        gone -= sum(spilled for given, left, spilled in events)
    return gone / len(events)


def _swim(events, side):
    distance = sum(2 * length * pairs for length, singles, pairs in events)
    if side == 0:
        distance += sum(length * singles for length, singles, pairs in events)
    return distance


def _pay(events, side):
    return (
        sum(
            (minutes - pause if side == 0 else minutes) * wage
            for minutes, pause, wage in events
        )
        / 60
    )


def answer(key, side, rows):
    """Recompute both cumulative and replacement goals in first-key order."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    cumulative = {
        "T035": _receipts,
        "T039": _water,
        "T042": _meals,
        "T043": _swim,
        "T046": _pay,
    }
    if key in cumulative:
        total = cumulative[key]
        return [[name, total(events, side)] for name, events in _groups(rows).items()]

    latest = {name: values for name, *values in rows}

    if key == "T033":
        if not latest:
            return []
        if side == 0:
            total_days = sum(days for (days,) in latest.values())
            return [
                [resident, 60_000 * days / total_days]
                for resident, (days,) in latest.items()
            ]
        return [[resident, 60_000 / len(latest)] for resident in latest]

    if key == "T034":
        result = []
        for band, (start, end, people) in latest.items():
            minutes = (_minutes(end) - _minutes(start)) % 1440
            cost = 200 * minutes if side == 0 else 6000 * ((minutes + 29) // 30)
            result.append([band, cost / people])
        return result

    if key == "T036":
        result = []
        for station, (liters, price) in latest.items():
            discount = Fraction(str(liters)) * 60
            credit = Fraction(str(price)) * 4 / 100
            if discount > credit if side == 0 else credit > discount:
                result.append(station)
        return result

    if key == "T037":
        result = []
        for tank, (volume, salt, removed) in latest.items():
            left = salt * (volume - removed) / volume if side == 0 else salt
            result.append([tank, left])
        return result

    if key == "T038":
        result = []
        for phrase, (wall, count, width) in latest.items():
            text = count * width
            if side == 0:
                text += 2 * max(0, count - 1)
            result.append([phrase, (wall - text) / 2])
        return result

    if key == "T040":
        result = []
        for cake, (original, new, grams) in latest.items():
            batch = grams * new**2 / original**2
            result.append([cake, batch if side == 0 else batch / 2])
        return result

    if key == "T041":
        return [
            [item, 100 * price / (base + gift if side == 0 else base)]
            for item, (base, gift, price) in latest.items()
        ]

    if key == "T044":
        result = []
        for grain, (mal, doe, servings) in latest.items():
            scaled = (10 * mal + doe) * servings
            result.append([grain, scaled / 10 if side == 0 else -(-scaled // 10)])
        return result

    if key == "T045":
        result = []
        for flower, (ordered, stock, bunch) in latest.items():
            needed = max(0, ordered - stock)
            bought = -(-needed // bunch) * bunch
            result.append([flower, bought if side == 0 else stock + bought - ordered])
        return result

    if key == "T047":
        result = []
        for item, (done, pattern) in latest.items():
            progress = done % pattern
            result.append([item, progress + 1 if side == 0 else pattern - progress])
        return result

    if key == "T048":
        capacity = {
            name: Fraction(str(stock)) // Fraction(str(per_burger)) - reserved
            for name, (stock, per_burger, reserved) in latest.items()
        }
        fewest = min(capacity.values(), default=0)
        if side == 0:
            return fewest
        return [name for name, count in capacity.items() if count == fewest]

    raise KeyError(key)
