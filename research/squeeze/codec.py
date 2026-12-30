"""Exact UTF-8 packing for Daero. Symbols are decoder actions, NOT existing BPE tokens."""
from collections import Counter
from struct import pack, iter_unpack

# 0..255 raw UTF-8 byte escapes; 256..11427 one Hangul syllable.
PHRASE = 256 + 11172
PROMPT = PHRASE + 8192
HISTORY = PROMPT + 512 * 16
WIDTH = 32
WINDOW = 1024
LIMIT = HISTORY + WINDOW * WIDTH
assert LIMIT <= 65536


def learn(programs):
    # Rank by document frequency over unique train sources, not paraphrase count.
    # Restrict span length so one symbol cannot name an entire application.
    docs = sorted(set(programs))
    candidates = []
    for width in range(2, 25):
        counts = Counter()
        for src in docs:
            counts.update({src[i:i + width] for i in range(len(src) - width + 1)})
        # Reserve more space for short fragments (also usable in unseen programs).
        budget = {2: 1800, 3: 1100, 4: 900, 5: 700, 6: 500}.get(width, 177)
        candidates.extend(sorted((s for s, n in counts.items() if n >= 2),
                                 key=lambda s: (-counts[s], s))[:budget])
    assert len(candidates) <= PROMPT - PHRASE
    return candidates


def encode(src, text, phrases, copy=True):
    """Shortest action path; no match can use future decoded characters."""
    n = len(src)
    cost = [0] * (n + 1)
    route = [None] * n
    for i in range(n - 1, -1, -1):
        c = ord(src[i]) - 0xAC00
        literal = [c + 256] if 0 <= c < 11172 else list(src[i].encode('utf8'))
        best = (cost[i + 1] + len(literal), i + 1, literal)
        for j in range(i + 2, min(n, i + 24) + 1):
            if cost[j] + 1 >= best[0]:
                continue
            code = phrases.get(src[i:j])
            if code is not None:
                best = (cost[j] + 1, j, [code])
        if copy:
            for source, stop, start, width, offset in (
                (text, min(len(text), 512), 0, 16, PROMPT),
                (src, i, max(0, i - WINDOW), WIDTH, HISTORY),
            ):
                for j in range(i + 2, min(n, i + width) + 1):
                    if cost[j] + 1 >= best[0]:
                        continue
                    pos = source.rfind(src[i:j], start, stop)
                    if pos < 0:
                        break
                    k = pos if offset == PROMPT else i - pos - 1
                    best = (cost[j] + 1, j, [offset + width * k + j - i - 1])
        cost[i], end, codes = best
        route[i] = end, codes
    result = []
    i = 0
    while i < n:
        i, codes = route[i]
        result.extend(codes)
    return pack('<' + 'H' * len(result), *result)


def decode(bits, text, book):
    out, raw = [], bytearray()
    def flush():
        if raw:
            out.extend(raw.decode('utf8'))
            raw.clear()
    for code, in iter_unpack('<H', bits):
        if code < 256:
            raw.append(code)
            continue
        flush()
        if code < PHRASE:
            out.append(chr(0xAC00 + code - 256))
        elif code < PROMPT:
            out.extend(book[code - PHRASE])
        else:
            if code < HISTORY:
                p, k = divmod(code - PROMPT, 16)
                source = text
            elif code < LIMIT:
                distance, k = divmod(code - HISTORY, WIDTH)
                p = len(out) - distance - 1
                source = out
            else:
                raise ValueError('Invalid code')
            if p < 0 or p + k >= len(source):
                raise ValueError('Invalid span')
            out.extend(source[p:p+k+1])
    flush()
    return ''.join(out)

