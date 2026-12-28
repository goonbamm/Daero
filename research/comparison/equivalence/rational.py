"""Exact checks for + - * / on at most three named inputs, no eval/exec.

Represent a polynomial as sparse terms keyed by a sorted tuple of variables.
Two rational functions agree on their common domain iff the difference of
the two cross products is the zero polynomial. Track every internal divisor
to prevent numeric checks from silently cancelling a division by zero.
"""

import ast
import math
import re
from dataclasses import dataclass
from fractions import Fraction as Q

SYMBOLS = "abc"
ONE = {(): Q(1)}


def join(a, b, scale=1):
    v = a.copy()
    for k, c in b.items():
        v[k] = v.get(k, 0) + scale * c
        if not v[k]:
            del v[k]
    return v


def product(a, b):
    if len(a) * len(b) > 10000:
        raise ValueError("Too many terms")
    out = {}
    for i, x in a.items():
        for j, y in b.items():
            term = tuple(sorted(i + j))
            out[term] = out.get(term, 0) + x * y
    return {k: v for k, v in out.items() if v}


def at(p, inputs):
    return sum((v * math.prod(inputs[k] for k in keys) for keys, v in p.items()), Q(0))


@dataclass
class Rational:
    num: dict
    den: dict
    guards: tuple = ()

    def apply(self, op, other):
        a, b = self.num, self.den
        c, d = other.num, other.den
        guards = self.guards + other.guards
        if op in (ast.Add, ast.Sub):
            return Rational(
                join(product(a, d), product(b, c), 1 if op is ast.Add else -1),
                product(b, d),
                guards,
            )
        if op is ast.Mult:
            return Rational(product(a, c), product(b, d), guards)
        if op is ast.Div:
            if not c:
                raise ValueError("Divisor is identically zero")
            return Rational(product(a, d), product(b, c), (*guards, c))
        raise ValueError("Only arithmetic operators are supported")

    def agrees(self, other):
        return product(self.num, other.den) == product(other.num, self.den)

    def evaluate(self, values):
        inputs = dict(zip(SYMBOLS[: len(values)], map(Q, values), strict=True))
        if any(at(g, inputs) == 0 for g in self.guards):
            raise ZeroDivisionError("Undefined expression at this input")
        return at(self.num, inputs) / at(self.den, inputs)


def constant(raw):
    q = Q(raw)
    return Rational({(): q} if q else {}, ONE)


def formula(text, variables):
    """Convert lexical identifiers to a/b/c in field order, never by label."""
    if not 1 <= len(variables) <= 3 or len(set(variables)) != len(variables):
        raise ValueError("Need distinct bound input controls")
    translate = dict(zip(variables, SYMBOLS[: len(variables)], strict=True))
    tokens = re.findall(r"\$?[\w가-힣]+(?:\.\d+)?|[+*/()-]|\S", text)
    if not tokens or len(tokens) > 120:
        raise ValueError("Invalid length")
    code = []
    for item in tokens:
        if item in translate:
            code.append(translate[item])
        elif re.fullmatch(r"[+*/()-]|\d{1,16}(?:\.\d{1,16})?", item):
            code.append(item)
        else:
            raise ValueError("Unknown term " + item[:40])
    normalized = " ".join(code)

    def visit(node):
        if isinstance(node, ast.Name) and node.id in translate.values():
            return Rational({(node.id,): Q(1)}, ONE)
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            return constant(ast.get_source_segment(normalized, node))
        if isinstance(node, ast.BinOp):
            return visit(node.left).apply(type(node.op), visit(node.right))
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
            return constant(0).apply(
                ast.Sub if isinstance(node.op, ast.USub) else ast.Add,
                visit(node.operand),
            )
        raise ValueError("Unexpected expression")

    return visit(ast.parse(normalized, mode="eval").body), normalized.replace(" ", "")
