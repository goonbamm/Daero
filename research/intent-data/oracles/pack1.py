"""Independent batch answers for T001 through T016."""

from datetime import date
from fractions import Fraction


def _latest(rows):
    return {name: values for name, *values in rows}


def _groups(rows):
    groups = {}
    for name, *values in rows:
        groups.setdefault(name, []).append(values)
    return groups


def _ties(scores, pick):
    if not scores:
        return []
    best = pick(scores.values())
    return [name for name, score in scores.items() if score == best]


def _minutes(clock):
    h, m = map(int, clock.split(":"))
    return 60 * h + m


def answer(key, side, rows):
    """Evaluate one goal on the complete prefix, preserving first key order."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    if key == "T001":
        result = []
        for item, (finished, working) in _latest(rows).items():
            deficit = finished - working
            result.append([item, max(0, deficit if side == 0 else -deficit)])
        return result

    if key == "T002":
        return [
            [flavor, sum(n for n, confirmed in orders if side == 0 or confirmed)]
            for flavor, orders in _groups(rows).items()
        ]

    if key == "T003":
        overruns = [actual - plan for plan, actual in _latest(rows).values()]
        if side == 0:
            return sum(n for n in overruns if n > 0)
        return max(0, sum(overruns))

    if key == "T004":
        result = []
        for day, intervals in _groups(rows).items():
            durations = [
                (_minutes(end) - _minutes(start)) % 1440 for start, end in intervals
            ]
            result.append([day, sum(durations) if side == 0 else max(durations)])
        return result

    if key == "T005":
        meets = all if side == 0 else any
        return [
            name
            for name, (veg, low_salt, closed) in _latest(rows).items()
            if not closed and meets((veg, low_salt))
        ]

    if key == "T006":
        result = []
        for clay, (diameter, percent) in _latest(rows).items():
            retained = (100 - percent) / 100
            value = diameter / retained if side == 0 else diameter * retained
            result.append([clay, value])
        return result

    if key == "T007":
        prices = {}
        for item, (price, discount, length) in _latest(rows).items():
            net = Fraction(str(price)) - Fraction(str(discount))
            prices[item] = net if side == 0 else net / Fraction(str(length))
        return _ties(prices, min)

    if key == "T008":
        occupancy = {
            room: sum(incoming - outgoing for incoming, outgoing in events)
            for room, events in _groups(rows).items()
        }
        if side == 0:
            return [[room, max(0, 25 - count)] for room, count in occupancy.items()]
        return [room for room, count in occupancy.items() if count > 25]

    if key == "T009":
        result = []
        for pitcher, innings in _groups(rows).items():
            total = sum(ordinary + foul for ordinary, foul, pickoff in innings)
            if side == 1:
                total += sum(pickoff for ordinary, foul, pickoff in innings)
            result.append([pitcher, total])
        return result

    if key == "T010":
        scores = {}
        for plant, (start, flower) in _latest(rows).items():
            bloom = date.fromisoformat(flower)
            scores[plant] = (
                (bloom - date.fromisoformat(start)).days if side == 0 else bloom
            )
        return _ties(scores, min)

    if key == "T011":
        result = []
        for coin, (target, have, size) in _latest(rows).items():
            shortage = max(0, target - have)
            full, remainder = divmod(shortage, size)
            result.append([coin, full + 1 if side == 0 and remainder else full])
        return result

    if key == "T012":
        result = []
        for store, events in _groups(rows).items():
            paid = sum(new for new, returned, exchange in events) * 1000
            refund = sum(returned for new, returned, exchange in events) * 1000
            result.append([store, paid - refund if side == 0 else paid + refund])
        return result

    if key == "T013":
        result = []
        for frame, (width, visible) in _latest(rows).items():
            covered = max(0, width - visible)
            result.append([frame, covered if side == 0 else covered / 2])
        return result

    if key == "T014":
        counts = {
            name: n for name, (n, available) in _latest(rows).items() if available
        }
        return _ties(counts, min if side == 0 else max)

    if key == "T015":
        units = 6 if side == 0 else 1
        return [
            [art, sum(singles + units * sets for singles, sets in events)]
            for art, events in _groups(rows).items()
        ]

    if key == "T016":
        result = []
        for design, (white, blue) in _latest(rows).items():
            rings = min(white // 3, blue // 2)
            result.append([design, rings if side == 0 else white - 3 * rings])
        return result

    raise KeyError(key)
