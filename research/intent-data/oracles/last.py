"""Independent event-history calculations for D25 through D32."""

from fractions import Fraction


def answer(key, side, rows):
    """Return the selected goal's answer, keeping keys in first-seen order."""
    if side not in (0, 1):
        raise ValueError("side must be 0 or 1")

    if key == "D25":
        errors = [actual - expected for expected, actual in rows]
        if not errors:
            return 0
        if side == 1:
            errors = [abs(error) for error in errors]
        return sum(errors) / len(errors)

    if key == "D31":
        latest = {machine: (start, minutes) for machine, start, minutes in rows}
        result = []
        for machine, (start, minutes) in latest.items():
            hours, minute = map(int, start.split(":"))
            finish = hours * 60 + minute + minutes
            if side == 1:
                finish += 5
            hour, minute = divmod(int(finish) % 1440, 60)
            result.append([machine, f"{hour:02d}:{minute:02d}"])
        return result

    groups = {}
    for name, *fields in rows:
        groups.setdefault(name, []).append(fields)

    if key == "D26":
        scores = {}
        for coffee, brews in groups.items():
            amounts = [amount for (amount,) in brews]
            if side == 0:
                # Compare means before rounding, including unequal sample sizes.
                scores[coffee] = sum(Fraction(str(n)) for n in amounts) / len(amounts)
            else:
                scores[coffee] = max(amounts)
        if not scores:
            return []
        best = max(scores.values())
        return [coffee for coffee, score in scores.items() if score == best]

    result = []
    for name, events in groups.items():
        if key == "D27":
            lengths = [length for (length,) in events]
            longest = max(lengths)
            if side == 0:
                value = longest - min(lengths)
            else:
                value = sum(longest - length for length in lengths) / len(lengths)
        elif key == "D28":
            attended = [minutes for minutes, absent in events if not absent]
            days = len(attended) if side == 0 else len(events)
            if days == 0:
                continue
            value = sum(attended) / days
        elif key == "D29":
            stamps = sum(n for (n,) in events)
            free_drinks, remaining = divmod(stamps, 8)
            value = free_drinks if side == 0 else remaining
        elif key == "D30":
            if side == 0:
                value = sum(max(0, minutes - 30) for (minutes,) in events)
            else:
                value = max(0, sum(minutes for (minutes,) in events) - 30)
        elif key == "D32":
            value = sum(amount for amount, donated in events if not donated)
            if side == 1:
                value += sum(amount for amount, donated in events if donated) / 2
        else:
            raise KeyError(key)
        result.append([name, value])
    return result
