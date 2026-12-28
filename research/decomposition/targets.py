"""Group every positive training target by typed graph. Use default literals
for the novelty audit because they cannot establish a new behavior."""

from collections import Counter
from itertools import chain
import sys
import json
from corpus import examples, GROUPS, HOLD
from context import contextual

counts = Counter()
rejected = 0
prompts = set()
for text, tags, _ in chain(examples(), contextual()):
    assert not any(pair <= set(tags) for pair in HOLD)
    assert set(tags).issubset(set().union(*GROUPS.values()))
    prompts.add(text)
    if not tags:
        rejected += 1
    else:
        counts[tuple(tags)] += 1
print(
    json.dumps(
        dict(
            examples=sum(counts.values()) + rejected,
            positive=sum(counts.values()),
            negative=rejected,
            graphs=len(counts),
            prompts=len(prompts),
            excludedPairs=len(HOLD),
        ),
        indent=2,
    ),
    file=sys.stderr,
)
for keys, n in counts.items():
    graph = {part: [v for v in vs if v in keys] for part, vs in GROUPS.items()}
    print(json.dumps(dict(graph=dict(graph, numbers={}), count=n)))
