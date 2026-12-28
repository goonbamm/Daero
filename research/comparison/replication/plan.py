"""Prepare paired orders for a future comparison. Never run a model or a renderer."""

import argparse
import json
import math
import random
from collections import Counter, defaultdict, deque
from itertools import combinations, pairwise
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DESIGNS = {
    "two": ("six", "category", ("genlet", "openui", "jsonRender", "a2ui", "outline")),
    "three": ("transfer", "operations", ("genlet", "openui", "outline", "compact")),
}


class GroupBudget:
    """Allow new groups using only completed group durations, in seconds."""

    def __init__(self, history=8, initial=240, margin=10):
        if (
            type(history) is not int
            or history < 1
            or not math.isfinite(initial)
            or not math.isfinite(margin)
            or initial <= 0
            or margin < 0
        ):
            raise ValueError("Invalid budget settings")
        self.recent = deque(maxlen=history)
        self.initial = initial
        self.margin = margin
        self.start = None

    def required(self):
        average = sum(self.recent) / len(self.recent) if self.recent else self.initial
        return average + self.margin

    def begin(self, now, deadline):
        if (
            self.start is not None
            or not math.isfinite(now)
            or not math.isfinite(deadline)
        ):
            raise ValueError("Invalid group start")
        if deadline - now < self.required():
            return False
        self.start = now
        return True

    def end(self, now, *, complete):
        if self.start is None or not math.isfinite(now) or now <= self.start:
            raise ValueError("Invalid group end")
        if complete:
            self.recent.append(now - self.start)
        self.start = None


def paired_order(tasks, study, seed):
    """Two opposite orders per author and task class, then a second pass."""
    _, field, arms = DESIGNS[study]
    rng = random.Random(seed)
    buckets = defaultdict(list)
    seen = set()
    for g in tasks:
        label = g["id"]
        if not isinstance(label, str) or not label or label in seen:
            raise ValueError("Expected unique nonempty request IDs")
        seen.add(label)
        buckets[(g.get("author", label[0]), g[field])].append(label)
    if not buckets or any(len(ids) != 4 for ids in buckets.values()):
        raise ValueError("Expected four requests per author and class")
    keys = sorted(buckets)
    for key in keys:
        buckets[key].sort()
        rng.shuffle(buckets[key])
    # Williams sequences. In the four-format design, a shift by two is
    # already the reverse. In the five-format design use all five shifts.
    base, period = ([0, 1, 4, 2, 3], 5) if len(arms) == 5 else ([0, 1, 3, 2], 2)
    names = list(arms)
    rng.shuffle(names)
    offset = rng.randrange(period)
    plan = []
    for _ in range(2):
        rng.shuffle(keys)
        for key in keys:
            order = [names[(x + offset) % len(arms)] for x in base]
            if rng.randrange(2):
                order.reverse()
            for row in (order, order[::-1]):
                plan.append({"id": buckets[key].pop(), "order": row})
            offset = (offset + 1) % period
    return plan


def check(plan, tasks, study):
    _, field, arms = DESIGNS[study]
    ix = {g["id"]: (g.get("author", g["id"][0]), g[field]) for g in tasks}
    if (
        len(plan) != len(ix)
        or len(ix) != len(tasks)
        or {r["id"] for r in plan} != set(ix)
    ):
        raise ValueError("Incorrect request set")
    for left, right in zip(plan[::2], plan[1::2], strict=True):
        if (
            ix[left["id"]] != ix[right["id"]]
            or sorted(left["order"]) != sorted(arms)
            or left["order"] != right["order"][::-1]
        ):
            raise ValueError("Missing matched pair")
    counts = {a: [0] * len(arms) for a in arms}
    precedes = Counter()
    adjacent = Counter()
    for row in plan:
        order = row["order"]
        for rank, arm in enumerate(order):
            counts[arm][rank] += 1
        precedes.update(combinations(order, 2))
        adjacent.update(pairwise(order))
    if any(precedes[x, y] * 2 != len(plan) for x in arms for y in arms if x != y):
        raise ValueError("Unbalanced pairwise order")
    links = [adjacent[x, y] for x in arms for y in arms if x != y]
    return {
        "goals": len(plan),
        "trials": len(plan) * len(arms),
        "eachPairInEachDirection": len(plan) // 2,
        "positions": counts,
        "adjacentRange": [min(links), max(links)],
    }


def example(study, path=None, seed=73):
    src = path or ROOT / DESIGNS[study][0] / "goals.json"
    goals = json.loads(src.read_bytes())
    schedule = paired_order(goals, study, seed)
    return {
        "study": study,
        "seed": seed,
        "summary": check(schedule, goals, study),
        "schedule": schedule,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("study", choices=DESIGNS)
    p.add_argument(
        "--tasks", type=Path, help="Array with id, author, and category or operations"
    )
    p.add_argument("--seed", type=int, default=73)
    p.add_argument("--summary", action="store_true")
    a = p.parse_args()
    x = example(a.study, a.tasks, a.seed)
    print(json.dumps(x["summary"] if a.summary else x, indent=2, ensure_ascii=False))
