"""Independent batch answers for T113 through T128."""

from fractions import Fraction


def _groups(rows):
    groups = {}
    for name, *fields in rows:
        groups.setdefault(name, []).append(fields)
    return groups


def _latest(rows):
    return {name: fields for name, *fields in rows}


def _ties(scores, pick):
    if not scores:
        return []
    best = pick(scores.values())
    return [name for name, score in scores.items() if score == best]


def _minutes(clock):
    hour, minute = map(int, clock.split(":"))
    return hour * 60 + minute


def _clock(minutes):
    hour, minute = divmod(int(minutes) % 1440, 60)
    return f"{hour:02d}:{minute:02d}"


def answer(key, side, rows):
    """Evaluate one goal from complete event history in first appearance order."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    if key == "T113":
        games = {}
        for first, second, a, b in rows:
            games.setdefault(first, []).append(a - b)
            games.setdefault(second, []).append(b - a)
        result = []
        for team, margins in games.items():
            played = len(margins) if side == 0 else sum(m != 0 for m in margins)
            if played:
                wins = sum(m > 0 for m in margins)
                result.append([team, 100 * wins / played])
        return result

    if key == "T114":
        loads = {}
        for roster, minutes in _latest(rows).values():
            reviewers = dict.fromkeys(name.strip() for name in roster.split(","))
            for name in reviewers:
                if name:
                    loads[name] = loads.get(name, 0) + (minutes if side == 0 else 1)
        return _ties(loads, max)

    if key == "T115":
        result = []
        for course, lessons in _groups(rows).items():
            if side == 0:
                enough = sum(m for m, submitted in lessons) >= 120
                qualifies = enough and any(submitted for m, submitted in lessons)
            else:
                qualifies = sum(m for m, submitted in lessons if submitted) >= 120
            if qualifies:
                result.append(course)
        return result

    if key == "T116":
        result = []
        for stop, (first, arrive, interval) in _latest(rows).items():
            start, here = _minutes(first), _minutes(arrive)
            wait = start - here if here < start else (start - here) % interval
            result.append([stop, wait if side == 0 else _clock(here + wait)])
        return result

    if key == "T117":
        arrivals = {
            destination: _minutes(start) + travel + transfer
            for destination, (start, travel, transfer) in _latest(rows).items()
        }
        if side == 0:
            return [[destination, _clock(end)] for destination, end in arrivals.items()]
        return [destination for destination, end in arrivals.items() if end >= 1440]

    if key == "T118":
        result = []
        for product, (quantity, price) in _latest(rows).items():
            free = quantity // 3
            units = free if side == 0 else quantity - free
            result.append([product, price * units])
        return result

    if key == "T119":
        result = []
        for team, jobs in _groups(rows).items():
            sheets = sum(n for (n,) in jobs)
            if side == 0:
                charge = 10 * min(sheets, 100) + 20 * max(sheets - 100, 0)
            else:
                charge = sheets * (20 if sheets > 100 else 10)
            result.append([team, charge])
        return result

    if key == "T120":
        result = []
        for artist, jobs in _groups(rows).items():
            if side == 0:
                total = sum(m for m, done in jobs)
                complete = sum(m for m, done in jobs if done)
            else:
                total = len(jobs)
                complete = sum(1 for m, done in jobs if done)
            result.append([artist, 100 * complete / total if total else 0])
        return result

    if key == "T121":
        errors = {}
        for trial, (target, measured) in _latest(rows).items():
            goal = Fraction(str(target))
            difference = abs(Fraction(str(measured)) - goal)
            errors[trial] = difference if side == 0 else difference / goal
        return _ties(errors, min)

    if key == "T122":
        result = []
        for car, trips in _groups(rows).items():
            distance = sum(km for km, liters in trips)
            fuel = sum(liters for km, liters in trips)
            result.append(
                [car, distance / fuel if side == 0 else 100 * fuel / distance]
            )
        return result

    if key == "T123":
        valid_days = [day for person, day, valid in rows if valid]
        return len(valid_days) if side == 0 else len(set(valid_days))

    if key == "T124":
        result = []
        for currency, exchanges in _groups(rows).items():
            cost = sum(amount * rate + fee for amount, rate, fee in exchanges)
            units = sum(amount for amount, rate, fee in exchanges)
            result.append([currency, cost if side == 0 else cost / units])
        return result

    if key == "T125":
        scores = {}
        for item, payments in _groups(rows).items():
            if not any(shared for cost, shared in payments):
                continue
            joint = sum(Fraction(str(cost)) for cost, shared in payments if shared)
            total = sum(Fraction(str(cost)) for cost, shared in payments)
            scores[item] = joint if side == 0 else joint / total
        return _ties(scores, max)

    if key == "T126":
        scores = {}
        for room, attempts in _groups(rows).items():
            times = [time for student, time in attempts]
            scores[room] = min(times) if side == 0 else sum(times) / len(times)
        best = min(scores.values(), default=0)
        return [[room, time - best] for room, time in scores.items()]

    if key == "T127":
        result = []
        for sport, registrations in _groups(rows).items():
            unpaid = sum(1 for person, paid in registrations if not paid)
            if unpaid and (side == 0 or unpaid == len(registrations)):
                result.append([sport, unpaid])
        return result

    if key == "T128":
        totals = {}
        for gift, votes in _latest(rows).values():
            totals[gift] = totals.get(gift, 0) + votes
        if side == 0:
            return _ties(totals, max)
        total = sum(totals.values())
        return [gift for gift, count in totals.items() if count * 2 > total]

    raise KeyError(key)
