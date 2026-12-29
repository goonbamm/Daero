"""Independent batch answers for T049 through T064."""


def _by_category(latest):
    groups = {}
    for category, *fields in latest.values():
        groups.setdefault(category, []).append(fields)
    return groups


def _ties(counts, pick):
    if not counts:
        return []
    best = pick(counts.values())
    return [name for name, score in counts.items() if score == best]


def answer(key, side, rows):
    """Preserve first key order, replacing only the records that are editable."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    if key == "T056":
        outstanding = {}
        for tool, sent, recovered, discarded in rows:
            outstanding.setdefault(tool, 0)
            outstanding[tool] += sent - recovered
            if side == 0:
                outstanding[tool] -= discarded
        return [tool for tool, n in outstanding.items() if n > 0]

    if key == "T064":
        played = {}
        for player, minutes, resting in rows:
            played.setdefault(player, 0)
            if not resting:
                played[player] += minutes
        return _ties(played, min if side == 0 else max)

    latest = {name: values for name, *values in rows}

    if key == "T049":
        result = []
        for garment, jobs in _by_category(latest).items():
            if side == 0:
                count = sum(1 for repaired, checked in jobs if repaired and not checked)
            else:
                count = sum(
                    1 for repaired, checked in jobs if not (repaired and checked)
                )
            result.append([garment, count])
        return result

    if key == "T050":
        matches = all if side == 0 else any
        return [
            task
            for task, (done, urgent, handover) in latest.items()
            if not done and matches((urgent, handover))
        ]

    if key == "T051":
        result = []
        for child, notices in _by_category(latest).items():
            active = [n for n, cancelled in notices if not cancelled]
            result.append([child, sum(active) if side == 0 else len(active)])
        return result

    if key == "T052":
        result = []
        for item, (first, second, stock) in latest.items():
            needed = int(first) + int(second) if side == 0 else int(first or second)
            result.append([item, max(0, needed - stock)])
        return result

    if key == "T053":
        return [
            name
            for name, (days, ready) in latest.items()
            if not ready and (0 <= days <= 3 if side == 0 else days < 0)
        ]

    if key == "T054":
        if side == 0:
            return sum(now != later for now, later in latest.values())
        return sum(1 for now, later in latest.values() if now and later)

    if key == "T055":
        return [
            photo
            for photo, (mine, theirs, printed) in latest.items()
            if not printed and int(mine) + int(theirs) == (1 if side == 0 else 2)
        ]

    if key == "T057":
        result = []
        for person, rentals in _by_category(latest).items():
            missing = any(returned < borrowed for borrowed, returned in rentals)
            if missing == (side == 0):
                result.append(person)
        return result

    if key == "T058":
        result = []
        for bank, segments in _by_category(latest).items():
            if side == 0:
                total = sum(length for length, done in segments)
                cleaned = sum(length for length, done in segments if done)
            else:
                total = len(segments)
                cleaned = sum(1 for length, done in segments if done)
            result.append([bank, 100 * cleaned / total])
        return result

    if key == "T059":
        return [
            tool
            for tool, (field, home, needed) in latest.items()
            if needed and not field and home == (side == 0)
        ]

    if key == "T060":
        eligible = {
            site: people
            for site, (shade, wet, people) in latest.items()
            if not wet and (shade or side == 1)
        }
        return _ties(eligible, min)

    if key == "T061":
        return [
            item
            for item, (usual, rain, work) in latest.items()
            if usual or rain or (side == 0 and work)
        ]

    if key == "T062":
        return [
            [series, sum(1 for volume, limited in books if limited == (side == 0))]
            for series, books in _by_category(latest).items()
        ]

    if key == "T063":
        available = all if side == 0 else any
        return sum(
            1
            for earlier, later, window in latest.values()
            if window and available((earlier, later))
        )

    raise KeyError(key)
