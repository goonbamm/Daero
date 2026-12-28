"""Read-only batch ETA. Never uses the answers or their scores.

The locked runner resets its group timer while traversing a full group.
Recompute group durations from durable UTC timestamps instead. No prompts,
weights or measurement parameters are changed by this reader.
"""

import argparse
import json
from datetime import datetime, timedelta
from pathlib import Path
from statistics import mean


def checkpoints(path):
    arms = None
    total = completed = 0
    last = []
    progress = []
    first = None
    with path.open("rb") as f:
        for raw in f:
            if not raw.endswith(b"\n"):
                break
            row = json.loads(raw)
            kind = row["event"]
            if kind == "header":
                arms = 5 if row["mode"] == "qwen" else 2
            if kind == "begin":
                if total % arms == 0:
                    first = datetime.fromisoformat(row["utc"])
                total += 1
            if kind == "trial":
                completed += 1
                if completed != total:
                    raise ValueError("Cannot estimate with interrupted cells")
                if total % arms == 0:
                    end = datetime.fromisoformat(row["utc"])
                    last.append((end - first).total_seconds())
                    recent = mean(last[-8:])
                    n = len(last)
                    progress.append(
                        {
                            "groups": n,
                            "utc": row["utc"],
                            "batchSeconds": round(last[-1], 3),
                            "recentMeanSeconds": round(recent, 3),
                            "projectedEndUtc": (
                                end + timedelta(seconds=(48 - n) * recent)
                            ).isoformat(timespec="seconds"),
                        }
                    )
    return {"received": completed, "started": total, "groups": progress}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("log", type=Path)
    p.add_argument("--all", action="store_true")
    args = p.parse_args()
    history = checkpoints(args.log)
    if not args.all:
        history["groups"] = history["groups"][-1:]
    print(json.dumps(history, indent=2))
