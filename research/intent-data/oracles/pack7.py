"""Independent batch answers for T097 through T112."""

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
    target = pick(scores.values())
    return [name for name, score in scores.items() if score == target]


def answer(key, side, rows):
    """Evaluate a goal on all supplied events, retaining first key order."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    if key == "T097":
        temperatures = {}
        for greenhouse, degrees in rows:
            temperatures.setdefault(greenhouse, []).append(degrees)
        if not temperatures:
            return 0
        if side == 0:
            return sum(max(t) for t in temperatures.values()) / len(temperatures)
        return max(sum(t) / len(t) for t in temperatures.values())

    if key == "T098":
        totals = {}
        for room, books in rows:
            totals[room] = totals.get(room, 0) + books
        if side == 0:
            return sum(max(0, 30 - n) for n in totals.values())
        return max(0, 30 * len(totals) - sum(totals.values()))

    if key == "T099":
        totals = {}
        for day, zone, payment in rows:
            group = day if side == 0 else zone
            totals[group] = totals.get(group, 0) + payment
        return sum(totals.values()) / len(totals) if totals else 0

    if key == "T100":
        return [
            light
            for light, (kelvin,) in _latest(rows).items()
            if (3200 <= kelvin <= 5600 if side == 0 else 3200 < kelvin < 5600)
        ]

    if key == "T101":
        scores = {}
        for shop, records in _groups(rows).items():
            days = [Fraction(str(n)) for (n,) in records]
            scores[shop] = max(days) if side == 0 else sum(days) / len(days)
        return _ties(scores, min)

    if key == "T102":
        counts = {}
        for song, votes in _latest(rows).values():
            counts[song] = counts.get(song, 0) + (votes if side == 0 else 1)
        return _ties(counts, max)

    if key == "T103":
        shortages = [
            people - stock for people, stock in _latest(rows).values() if people > stock
        ]
        return sum(shortages) if side == 0 else len(shortages)

    if key == "T104":
        result = []
        for athlete, races in _groups(rows).items():
            times = [
                time + penalty for time, penalty in races if side == 0 or penalty == 0
            ]
            if times:
                result.append([athlete, min(times)])
        return result

    if key == "T105":
        result = []
        for athlete, arrows in _groups(rows).items():
            high = [score for (score,) in arrows if score >= 8]
            if side == 0:
                result.append([athlete, 100 * len(high) / len(arrows)])
            elif high:
                result.append([athlete, sum(high) / len(high)])
        return result

    if key == "T106":
        result = []
        for runner, (target, actual) in _latest(rows).items():
            if actual <= target:
                saved = target - actual
                value = saved if side == 0 or saved == 0 else 100 * saved / target
                result.append([runner, value])
        return result

    if key == "T107":
        speeds = {}
        for route, walks in _groups(rows).items():
            measurements = [(Fraction(str(d)), Fraction(str(t))) for d, t in walks]
            if side == 0:
                distance = sum(d for d, t in measurements)
                duration = sum(t for d, t in measurements)
                speeds[route] = distance / duration
            else:
                speeds[route] = max(d / t for d, t in measurements)
        return _ties(speeds, max)

    if key == "T108":
        amounts = {
            title: (booked - cancelled if side == 0 else cancelled) * price
            for title, (booked, cancelled, price) in _latest(rows).items()
        }
        return _ties(amounts, max)

    if key == "T109":
        result = []
        for topic, books in _groups(rows).items():
            borrowed = sum(1 for title, checked_out in books if checked_out)
            matches = borrowed > len(books) - borrowed if side == 0 else borrowed == 0
            if matches:
                result.append(topic)
        return result

    if key == "T110":
        return [
            club
            for club, (signed, capacity) in _latest(rows).items()
            if 5 * signed >= 4 * capacity and (side == 1 or signed < capacity)
        ]

    if key == "T111":
        works = _latest(rows)
        if not works:
            return 0
        total = sum(goal for count, goal in works.values())
        accepted = sum(
            count if side == 0 else min(count, goal) for count, goal in works.values()
        )
        return 100 * accepted / total

    if key == "T112":
        meets = all if side == 0 else any
        days = 0
        for sessions in _groups(rows).values():
            minutes = sum(m for m, n in sessions)
            interruptions = sum(n for m, n in sessions)
            if meets((minutes >= 90, interruptions <= 2)):
                days += 1
        return days

    raise KeyError(key)
