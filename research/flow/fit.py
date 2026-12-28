"""Use the original training loop, initialization and tokenizer across four arms."""

import sys

from data import OPS, SCOPES, UNITS, allowed, stream, training

import train as base  # isort: skip


def install(mode):
    if mode != "old":
        base.OPS, base.UNITS, base.SCOPES = OPS, UNITS, SCOPES

    def examples(n, seed=None):
        rows = training(mode, n) if seed is None else stream(n, seed, mode)
        for text, g in rows:
            assert allowed(g)
            yield text, g

    # data.allowed checks the new exclusion list, replacing Wiring's original list.
    base.HOLD = []
    base.stream = examples


if __name__ == "__main__":
    mode, path = sys.argv[1:]
    assert mode in ("old", "common", "teacher", "rule")
    install(mode)
    common = mode in ("old", "common")
    base.train(path, 8192 if common else 20480, 3 if common else 5)
