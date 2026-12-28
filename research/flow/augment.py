"""Second pass on broader conversational fragments and contrastive edits."""

import json
import random

from data import HERE, allowed, blank, node, record, stream, tokens


def contrasts(rng, lex, n):
    for _ in range(n // 8):
        u = rng.choice(list(lex["units"]))
        subject = rng.choice(lex["units"][u])
        x = rng.choice([4, 5, 8, 10, 25, 40, 60, 100, 120, 200, 500, 1000])
        prefix = rng.choice(lex["context"]) + " " + subject
        if any(c.isdigit() for c in prefix):
            prefix = subject
        for each, word in [(True, "건당"), (False, "총합")]:
            text = f"{prefix} 기록을 {word} {x}까지만 인정해서 얼마나 쌓였는지 확인할래"
            g = record(u, "sum", where=("lo", x))
            if not each:
                g = blank()
                g[0] = node("input", unit=u, scope="row")
                g[3] = node("fixed", unit="상한", value=x)
                g[11] = node("sum", 0, scope="all")
                g[13] = node("lo", 11, 3)
                g[15] = node("append")
            yield text, g
        for op, word in [("ge", "이상"), ("lt", "미만")]:
            yield (
                f"{prefix} 가운데 {x} {word}인 것만 다 더해 줘",
                record(u, "sum", where=(op, x)),
            )
        for edit, word in [(True, "수정"), (False, "추가")]:
            yield (
                f"{prefix} 기록을 {word}한 뒤 합산 결과가 궁금해",
                record(u, "sum", edit=edit),
            )
        budget = x * 100
        for cost, word in [(True, "총비용"), (False, "최대 수량")]:
            g = blank()
            g[0] = node("input", unit="단가")
            g[5] = node("fixed", unit="예산", value=budget)
            g[13] = node("floorDiv", 5, 0)
            if cost:
                g[14] = node("mul", 13, 0)
            g[15] = node("calculate")
            yield (
                f"{rng.choice(lex['context'])} {budget}원 안에서 최대한 많이 사면 {word}이 얼마일까",
                g,
            )


def varieties(rng, lex, n):
    pick = rng.choice
    sent = 0
    while sent < n:
        unit = pick(list(lex["units"]))
        metric = pick(list(lex["metrics"]))
        k = pick([0, 0, 0, 1, 1, 1, 2])
        leader = bool(k) and rng.random() < 0.25
        edit = rng.random() < 0.28
        where = None
        if rng.random() < 0.21:
            op = pick(["lt", "ge", "gt", "le"])
            limit = pick([4, 8, 15, 20, 50, 100, 200, 500, 1000])
            where = op, limit
        g = record(unit, metric, k, edit, leader, where=where)
        if not allowed(g):
            continue
        words = [pick(lex["units"][unit]), pick(lex["metrics"][metric])]
        if k:
            words.insert(
                rng.randrange(2), pick(lex["keys"]["double" if k == 2 else "single"])
            )
        if where:
            words.insert(
                -1,
                str(limit)
                + {"lt": " 미만", "ge": " 이상", "gt": " 초과", "le": " 이하"}[op]
                + "만",
            )
        if leader:
            words.append(pick(lex["leaders"]))
        if edit:
            words.insert(rng.randrange(len(words) + 1), pick(lex["edits"]))
        if rng.random() < 0.68:
            words.insert(0, pick(lex["context"]))
        if rng.random() < 0.75:
            words.append(pick(lex["end"]))
        text = " ".join(words)
        if len(tokens(text)) > 48:
            continue
        sent += 1
        yield text, g


def augment(n, seed=803):
    rng = random.Random(seed)
    lex = json.loads((HERE / "colloquial.json").read_text())

    def rows():
        yield from stream(n // 3, seed)
        pairs = (n // 6 // 8) * 8
        yield from contrasts(rng, lex, pairs)
        yield from varieties(rng, lex, n - n // 3 - pairs)

    for text, g in rows():
        assert allowed(g) and 0 < len(tokens(text)) <= 48
        for x in g:
            if x["op"] == "fixed" and "at" not in x:
                x["at"] = tokens(text).index(str(x["value"]))
        yield text, g


if __name__ == "__main__":
    import sys

    from fit import base, install

    install("teacher")
    if len(sys.argv) == 1:
        for _, g in augment(12288):
            print(json.dumps(g, ensure_ascii=False, separators=(",", ":")))
    else:
        base.train(sys.argv[2], 12288, 3, init=sys.argv[1])
