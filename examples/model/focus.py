"""Subset the existing grammar. Never put user bytes or model bytes in a rule."""
from pathlib import Path

# Same chat prefix and binding language for every shape. Only the grammar
# after the last user token changes. They can all decline and fall back.
ROOTS = {
    "equation": '"=" space calculation',
    "temporal": '("by " label sep ("latest " | "earliest ") label ordering? | ("latest " | "earliest ") label)',
    "pending": '"text " label (sep "text " label)? sep "done"',
    "grouped": 'grouped',
}
CALCULATION = """
calculation ::= term space op space expr | ("abs"|"floor"|"ceil"|"sqrt") "(" expr ")" | ("max"|"min") "(" expr "," space expr ")" | "(" expr ")"
"""


def source(shape):
    grammar = Path(__file__).with_name("implicit.gbnf").read_text()
    head, _, body = grammar.partition("root ::=")
    if not body:
        raise ValueError("Missing short grammar")
    rules = body.split("\n", 1)[1]
    return (head + 'root ::= ("?" | "UNSUPPORTED" | ' + ROOTS[shape] +
            ') "\\n"?\n' + rules + (CALCULATION if shape == "equation" else ""))


def build():
    from llama_cpp import LlamaGrammar
    return {key: LlamaGrammar.from_string(source(key), verbose=False) for key in ROOTS}
