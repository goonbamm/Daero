"""Independent batch answers for T017 through T032."""

from datetime import date, timedelta
from fractions import Fraction


def _days(start, end):
    return (date.fromisoformat(end) - date.fromisoformat(start)).days


def _minutes(clock):
    h, m = map(int, clock.split(":"))
    return 60 * h + m


def _elapsed(start, end):
    return (_minutes(end) - _minutes(start)) % 1440


def answer(key, side, rows):
    """Keep the first position of each key and replace its whole record."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")
    latest = {name: values for name, *values in rows}

    if key == "T017":
        return [
            jar
            for jar, (stored, checked) in latest.items()
            if (_days(stored, checked) >= 5) == (side == 0)
        ]

    if key == "T018":
        counts = {}
        for office, asked, answered in latest.values():
            counts.setdefault(office, 0)
            if not answered and (asked or side == 1):
                counts[office] += 1
        return [[office, count] for office, count in counts.items()]

    if key == "T019":
        target = [True, False] if side == 0 else [False, True]
        return [question for question, results in latest.items() if results == target]

    if key == "T020":
        return [
            segment
            for segment, (wait, ride, walk) in latest.items()
            if (wait + ride if side == 0 else ride) < walk
        ]

    if key == "T021":
        result = []
        for plot, (base, cycle) in latest.items():
            periods = cycle - 1 if side == 0 else cycle
            sow = date.fromisoformat(base) + timedelta(weeks=2 * periods)
            result.append([plot, sow.isoformat()])
        return result

    if key == "T022":
        result = []
        for car, (start, end) in latest.items():
            billable = max(0, _elapsed(start, end) - 30)
            blocks, extra = divmod(billable, 10)
            if side == 0 and extra:
                blocks += 1
            result.append([car, 500 * blocks])
        return result

    if key == "T023":
        result = []
        for food, (stock, ration) in latest.items():
            days = Fraction(str(stock)) // Fraction(str(ration))
            result.append([food, days if side == 0 else max(0, days - 3)])
        return result

    if key == "T024":
        return [
            book
            for book, (deadline, checked, returned) in latest.items()
            if not returned
            and (checked > deadline if side == 0 else checked == deadline)
        ]

    if key == "T025":
        return [
            seat
            for seat, (end, start, prep) in latest.items()
            if _minutes(start) - _minutes(end) >= 20 + (prep if side == 0 else 0)
        ]

    if key == "T026":
        result = []
        for plan, (visits, weeks) in latest.items():
            value = visits / weeks if side == 0 else -(-visits // weeks)
            result.append([plan, value])
        return result

    if key == "T027":
        result = []
        for word, (learned, check) in latest.items():
            elapsed = _days(learned, check)
            due = elapsed in (1, 7) if side == 0 else 1 <= elapsed <= 7
            if due:
                result.append(word)
        return result

    if key == "T028":
        result = []
        for route, (departure, walk, elevator) in latest.items():
            leave = _minutes(departure) - walk
            if side == 0:
                leave -= elevator
            hour, minute = divmod(int(leave) % 1440, 60)
            result.append([route, f"{hour:02d}:{minute:02d}"])
        return result

    if key == "T029":
        counts = {}
        for subject, booked, done in latest.values():
            counts.setdefault(subject, 0)
            if not done and booked == bool(side):
                counts[subject] += 1
        return [[subject, count] for subject, count in counts.items()]

    if key == "T030":
        return [
            show
            for show, (arrive, begin, end, bus) in latest.items()
            if (side == 1 or arrive <= begin) and _minutes(bus) - _minutes(end) >= 10
        ]

    if key == "T031":
        return sum(
            1
            for morning, night in latest.values()
            if not night and (side == 1 or not morning)
        )

    if key == "T032":
        result = []
        for phrase, (start, mark) in latest.items():
            seconds = 60 * _elapsed(start, mark)
            result.append([phrase, seconds if side == 0 else max(0, seconds - 10)])
        return result

    raise KeyError(key)
