"""Decode the small CTC head. No dataset or example sentences in inference."""
from itertools import groupby

import numpy as np


NATIVE = ('', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉')
TENS = ('', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔')
DIGIT = '영일이삼사오육칠팔구'
UNIT = ' 십백천만'


def sino(n):
    return ''.join(('' if digit == '1' and i else DIGIT[int(digit)]) + UNIT[i].strip()
                   for i, digit in reversed(list(enumerate(str(n)[::-1]))) if digit != '0')


def native(n):
    return '스무' if n == 20 else TENS[n // 10] + NATIVE[n % 10]


COUNT = {native(k): k for k in range(1, 100)}


def numeral(word):
    if word in COUNT:
        return COUNT[word]
    value = pending = 0
    for c in word:
        if c in DIGIT:
            pending = DIGIT.index(c)
        elif c in UNIT:
            value += (pending or 1) * 10 ** UNIT.index(c)
            pending = 0
        else:
            return None
    value += pending
    return value if 0 < value < 100000 and sino(value) == word else None


def render(tags):
    numbers = []
    text = []
    for numeric, group in groupby(tags, lambda token: token.startswith('#')):
        word = ''.join(t[-1] for t in group)
        if numeric:
            value = numeral(word)
            numbers.append(value)
            text.append(str(value) if value else word)
        else:
            text.append(word)
    return numbers, ''.join(text)


def greedy(logits, labels):
    best = np.argmax(logits, -1)
    return [labels[int(t)] for t, _ in groupby(best) if t]


def quantized(source, target):
    """Per-output int8 kernels. Biases and per-channel scales stay float32."""
    packed = {}
    with np.load(source, allow_pickle=False) as src:
        for key in src.files:
            value = src[key]
            if key.endswith('.weight'):
                axes = tuple(range(1, value.ndim))
                scale = np.maximum(np.max(abs(value), axis=axes, keepdims=True), 1e-6) / 127
                packed[key] = np.rint(value / scale).astype('i1')
                packed[key[:-6] + 'scale'] = scale
            else:
                packed[key] = value
    np.savez_compressed(target, **packed)


class Head:
    """NumPy inference on top of a local encoder. Load data arrays only."""
    def __init__(self, path):
        with np.load(path, allow_pickle=False) as arrays:
            self.labels = arrays['labels'].tolist()
            if (not isinstance(self.labels, list) or self.labels[:2] != ['', '·'] or
                    any(not isinstance(w, str) or not 1 <= len(w) <= 2 or
                        (len(w) == 2 and w[0] != '#') or not '가' <= w[-1] <= '힣'
                        for w in self.labels[2:])):
                raise ValueError('Unexpected CTC alphabet')

            def layer(name):
                w = arrays[name + '.weight']
                if w.dtype == np.int8:
                    w = w * arrays[name + '.scale']
                bias = arrays[name + '.bias']
                if (w.dtype != np.float32 or bias.dtype != w.dtype or
                        bias.shape != (w.shape[0],) or
                        not (np.isfinite(w).all() and np.isfinite(bias).all())):
                    raise ValueError('Unexpected convolution parameters')
                return w, bias

            self.lift = layer('lift')
            self.out = layer('out')
            depth = sum(n.startswith('blocks.') and n.endswith('.weight') for n in arrays.files)
            self.blocks = [layer('blocks.' + str(i)) for i in range(depth)]
            width = len(self.lift[1])
            if (not 1 <= depth <= 5 or self.lift[0].shape != (width, 512) or
                    self.out[0].shape != (len(self.labels), width) or
                    any(w.shape != (width, width, 3) for w, _ in self.blocks)):
                raise ValueError('Unexpected model dimensions')
            self.blocks = [(np.ascontiguousarray(w.transpose(0, 2, 1).reshape(width, width * 3)), b)
                           for w, b in self.blocks]

    def __call__(self, frames):
        weight, bias = self.lift
        x = np.maximum(0, (frames * 2.7) @ weight.T + bias)
        size = len(x)
        for layer, (w, b) in enumerate(self.blocks):
            stride = 2 ** layer
            padded = np.pad(x, ((stride, stride), (0, 0)))
            context = np.concatenate([padded[k:k + size] for k in (0, stride, stride * 2)], axis=1)
            x = np.maximum(0, x + context @ w.T + b)
        weight, bias = self.out
        return x @ weight.T + bias

    def read(self, frames):
        return render(greedy(self(frames), self.labels))
