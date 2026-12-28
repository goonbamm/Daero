"""A second reading of Korean quantities, using the microphone audio only.

The ordinary word transcript and this CTC interpretation are separate.
No task lookup, target count, reference expression or transcript goes into
the acoustic network. A blank result asks the UI to keep the ordinary ASR.
"""
import re
from threading import Lock

import numpy as np

from acoustics import Encoder, RATE
from ear import Head, greedy, render


def active_pcm(pcm):
    """Drop trailing quiet samples already received. Never predict the end."""
    x = np.frombuffer(pcm, dtype='<i2')
    if not RATE // 2 <= len(x) <= RATE * 20:
        return b''
    above = np.flatnonzero(np.abs(x.astype(np.int32)) >= 164)
    if len(above) < RATE // 40 or above[-1] < RATE // 2:
        return b''
    return pcm[:2 * (int(above[-1]) + 1)]


def reading(tags):
    values, text = render(tags)
    if not (2 <= len(values) <= 6 and all(values)):
        return ''
    # This head retains useful units and verbs, but may miss names and
    # uncommon syllables. Mark the omitted words explicitly for the reader.
    text = re.sub('·+', '…', text)
    if not (len(text) <= 220 and list(map(int, re.findall('[0-9]+', text))) == values):
        return ''
    return text


class NumericReview:
    """One bounded non-streaming pass. Repeated calls need no model reload."""
    on_pause = True
    max_age = 12  # Drop previews older than 960 ms. Final decoding always uses the full recording.

    def __init__(self, directory, head):
        self.encoder = Encoder(directory)
        self.head = Head(head)
        self.lock = Lock()

    def __call__(self, pcm):
        clip = active_pcm(pcm)
        if not clip:
            return ''
        with self.lock:
            frames = self.encoder(clip)
            return reading(greedy(self.head(frames), self.head.labels))
