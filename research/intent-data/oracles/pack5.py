"""Independent batch answers for T065 through T080."""

from datetime import date, timedelta


def _minutes(clock):
    hour, minute = map(int, clock.split(":"))
    return hour * 60 + minute


def answer(key, side, rows):
    """Evaluate one goal, preserving initial key order and all relevant events."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    if key == "T065":
        counts = {}
        for player, last, exempt in rows:
            counts.setdefault(player, 0)
            if last and not exempt:
                counts[player] += 1
        return [
            [player, 500 * (n if side == 0 else min(n, 1))]
            for player, n in counts.items()
        ]

    if key == "T069":
        balances = {}
        for neighbor, borrowed, returned in rows:
            balances.setdefault(neighbor, 0)
            balances[neighbor] += borrowed - returned
        positive = [n for n in balances.values() if n > 0]
        return len(positive) if side == 0 else sum(positive)

    if key == "T071":
        visits = {}
        for spot, minutes, bites in rows:
            visits.setdefault(spot, []).append((minutes, bites))
        result = []
        for spot, records in visits.items():
            if side == 0:
                minutes = sum(m for m, n in records)
                rate = 60 * sum(n for m, n in records) / minutes
            else:
                rate = sum(60 * n / m for m, n in records) / len(records)
            result.append([spot, rate])
        return result

    latest = {name: values for name, *values in rows}

    if key == "T066":
        differences = {}
        for menu, count, iced in latest.values():
            differences.setdefault(menu, 0)
            differences[menu] += count if iced else -count
        return [[menu, n if side == 0 else abs(n)] for menu, n in differences.items()]

    if key == "T067":
        result = []
        for team, times in latest.items():
            a, b, c, d = map(_minutes, times)
            overlap = max(0, min(b, d) - max(a, c))
            combined = (b - a) + (d - c)
            result.append([team, overlap if side == 0 else combined])
        return result

    if key == "T068":
        result = []
        for wall, (space, desk, cabinet, gap) in latest.items():
            free = space - desk - cabinet
            fits = free >= gap if side == 0 else 0 <= free < gap
            if fits:
                result.append(wall)
        return result

    if key == "T070":
        result = []
        for ingredient, (amount, total, target) in latest.items():
            scale = target if side == 0 else target - total
            result.append([ingredient, amount * scale / total])
        return result

    if key == "T072":
        pending = {
            bed: check_in
            for bed, (check_in, changed, reused) in latest.items()
            if reused and not changed
        }
        if not pending:
            return []
        target = min(pending.values()) if side == 0 else max(pending.values())
        return [bed for bed, check_in in pending.items() if check_in == target]

    if key == "T073":
        city = {}
        for flight, (arrival, boarding, one_way, buffer) in latest.items():
            transfer = (_minutes(boarding) - _minutes(arrival)) % 1440
            city[flight] = max(0, transfer - 2 * one_way - buffer)
        if side == 0:
            return [[flight, minutes] for flight, minutes in city.items()]
        return [flight for flight, minutes in city.items() if minutes >= 60]

    if key == "T074":
        result = []
        for tea, (first, increase, n) in latest.items():
            if side == 0:
                seconds = first + increase * (n - 1)
            else:
                seconds = n * first + increase * (n * (n - 1) // 2)
            result.append([tea, seconds])
        return result

    if key == "T075":
        oldest = min((day for soup, n, day in latest.values()), default=None)
        servings = {}
        for soup, count, frozen in latest.values():
            if frozen == oldest:
                servings.setdefault(soup, 0)
                servings[soup] += count
        if side == 0:
            return sum(servings.values())
        return [[soup, n] for soup, n in servings.items()]

    if key == "T076":
        result = []
        for tray, (eat, grow, sprout) in latest.items():
            duration = grow if side == 0 else grow + sprout
            start = date.fromisoformat(eat) - timedelta(days=duration)
            result.append([tray, start.isoformat()])
        return result

    if key == "T077":
        return [[scene, fields[side]] for scene, fields in latest.items()]

    if key == "T078":
        return [
            album
            for album, (expected, actual, country, origin) in latest.items()
            if expected == actual and (country == origin) == (side == 0)
        ]

    if key == "T079":
        rest = 0 if side == 0 else 30
        return [
            day
            for day, (end, sleep, call) in latest.items()
            if _minutes(end) + sleep + rest <= _minutes(call)
        ]

    if key == "T080":
        return [
            [car, floor if side == 0 else pillar]
            for car, (floor, pillar, exited) in latest.items()
            if not exited
        ]

    raise KeyError(key)
