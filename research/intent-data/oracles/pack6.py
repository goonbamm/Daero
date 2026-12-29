"""Independent batch answers for T081 through T096."""

from collections import Counter
from fractions import Fraction


def _latest(rows):
    return {name: fields for name, *fields in rows}


def _ranks(scores):
    """The first position of a tied score gives its competition rank."""
    positions = {}
    for rank, score in enumerate(sorted(scores.values(), reverse=True), 1):
        positions.setdefault(score, rank)
    return {name: positions[score] for name, score in scores.items()}


def _table(values):
    return [[name, value] for name, value in values.items()]


def _ties(scores, pick):
    if not scores:
        return []
    target = pick(scores.values())
    return [name for name, score in scores.items() if score == target]


def _games(rows):
    games = {}
    for first, second, a, b in rows:
        games.setdefault(first, []).append((a, b))
        games.setdefault(second, []).append((b, a))
    return games


def _names(text):
    trimmed = (field.strip() for field in text.split(","))
    return list(dict.fromkeys(name for name in trimmed if name))


def _mentions(lines):
    counts = Counter()
    for line in lines:
        counts.update(_names(line))
    return counts


def answer(key, side, rows):
    """Use all supplied events, retaining initial key order in the output."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    if key == "T081":
        scores = {
            name: (main, prelim) if side == 0 else main
            for name, (main, prelim) in _latest(rows).items()
        }
        return _table(_ranks(scores))

    if key == "T082":
        runners = _latest(rows)
        scores = {
            name: score
            for name, (score, veteran) in runners.items()
            if side == 0 or not veteran
        }
        ranks = _ranks(scores)
        return [
            name
            for name, (score, veteran) in runners.items()
            if not veteran and ranks[name] <= 2
        ]

    if key == "T083":
        heights = {}
        for team, height in rows:
            heights.setdefault(team, []).append(Fraction(str(height)))
        scores = {
            team: max(values) if side == 0 else sum(values) / len(values)
            for team, values in heights.items()
        }
        return _table(_ranks(scores))

    if key == "T084":
        entries = _latest(rows)
        scores = {
            name: score
            for name, (score, cancelled) in entries.items()
            if side == 0 or not cancelled
        }
        ranks = _ranks(scores)
        return [
            [name, ranks[name]]
            for name, (score, cancelled) in entries.items()
            if not cancelled
        ]

    if key == "T085":
        return [
            [team, sum(a if side == 0 else a - b for a, b in games)]
            for team, games in _games(rows).items()
        ]

    if key == "T086":
        result = []
        for player, games in _games(rows).items():
            points = 3 * sum(a > b for a, b in games)
            if side == 0:
                points += sum(a == b for a, b in games)
            result.append([player, points])
        return result

    if key == "T087":
        result = []
        for team, games in _games(rows).items():
            margins = [a - b for a, b in games]
            if side == 0:
                value = sum(abs(m) for m in margins) / len(margins)
            else:
                value = abs(sum(margins) / len(margins))
            result.append([team, value])
        return result

    if key == "T088":
        totals = {
            team: sum(a > b for a, b in games)
            if side == 0
            else sum(a for a, b in games)
            for team, games in _games(rows).items()
        }
        return _ties(totals, max)

    if key == "T089":
        if side == 0:
            lines = (text for (text,) in _latest(rows).values())
        else:
            lines = (text for member, text in rows)
        return _table(_mentions(lines))

    if key == "T090":
        lines = (
            text for text, published in _latest(rows).values() if published or side == 1
        )
        return _table(_mentions(lines))

    if key == "T091":
        counts = _mentions(text for (text,) in _latest(rows).values())
        return _ties(counts, max if side == 0 else min)

    if key == "T092":
        totals = {}
        for text, points in _latest(rows).values():
            members = _names(text)
            if not members:
                continue
            share = points / len(members) if side == 0 else points
            for person in members:
                totals[person] = totals.get(person, 0) + share
        return _table(totals)

    if key == "T093":
        places = {place for person, place in rows}
        visits = {}
        for person, place in rows:
            visits.setdefault(person, set()).add(place)
        return [
            person for person, seen in visits.items() if (seen == places) == (side == 0)
        ]

    if key == "T094":
        tasks = set()
        credit = {}
        for student, task, passed in rows:
            tasks.add(task)
            credit.setdefault(student, set())
            if passed or side == 1:
                credit[student].add(task)
        return sum(done == tasks for done in credit.values())

    if key == "T095":
        result = []
        for order, (item, roster) in _latest(rows).items():
            count = len(_names(roster))
            matches = count == 1 if side == 0 else count > 1
            if matches:
                result.append(order)
        return result

    if key == "T096":
        counts = _mentions(
            text for text, taking_part in _latest(rows).values() if taking_part
        )
        if side == 0:
            return sum(n >= 2 for n in counts.values())
        return sum(n == 1 for n in counts.values())

    raise KeyError(key)
