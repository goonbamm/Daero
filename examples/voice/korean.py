"""A local preference between two complete Korean transcripts, never a rewrite."""
import math
import re


def prefer(first, second, analyze):
    # Restrict the hint to similar, short comparisons without digits or
    # symbols. Numeric and UI semantics are checked separately in the app.
    if not all(re.fullmatch(r"[가-힣 ,.?!]{4,160}", s) for s in (first, second)):
        return False
    if not (re.search(r"어느|어떤|누가|누구", second) and
            re.search(r"가장|제일", second) and re.search(r"가장|제일", first)):
        return False
    if any(re.search(r"아니|말고|대신|제외|않|싫", s) for s in (first, second)):
        return False

    def score(s):
        text = s.strip(" ,.?!")
        _, value = analyze(text, top_n=1)[0]
        return value / len(text.replace(" ", ""))

    a, b = score(first), score(second)
    # A development margin in log score per non-space syllable, not a
    # probability of correctness. Near ties stay with the live stream.
    return math.isfinite(a) and math.isfinite(b) and b - a >= 0.4


def scorer():
    from kiwipiepy import Kiwi
    model = Kiwi(num_workers=1)
    model.analyze("한국어", top_n=1)  # pay the one-time setup cost before listening
    return lambda first, second: prefer(first, second, model.analyze)
