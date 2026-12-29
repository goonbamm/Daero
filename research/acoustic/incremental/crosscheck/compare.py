"""Two fixed end checks that never replace, fill or rewrite an acoustic plan.

The optional character path decodes the compact acoustic sequence. It has
only the two support columns of the frozen lexical baseline. The no-text
control does not instantiate the decoder or use the lexical features.
"""

from dataclasses import replace

import numpy as np
from agreement.consensus import HEAD, Rule, State, gate, proposals
from common import sha
from lexical import grams
from policy import estimates


class Support:
    def __init__(self):
        import json

        path = HEAD / "lexical.npz"
        digest = json.loads((HEAD / "config.json").read_text())["lexicalSHA256"]
        if sha(path.read_bytes()) != digest:
            raise ValueError("Expected the frozen character weights")
        with np.load(path, allow_pickle=False) as f:
            self.vocab = {word: i for i, word in enumerate(f["vocab"])}
            self.weight = f["weight"][:, -2:].copy()
            self.bias = f["bias"][-2:].copy()
        assert self.weight.size + self.bias.size == 28002

    def logits(self, text):
        keys = sorted(self.vocab[g] for g in grams(text) if g in self.vocab)
        return self.bias + self.weight[keys].sum(0)


class Check(State):
    def __init__(self, acoustic, decoder=None, support=None):
        super().__init__(acoustic, Rule(0.50, 0.60, 0.40))
        if (decoder is None) != (support is None):
            raise ValueError("Either both the decoder and support model or neither")
        self.decoder = decoder
        self.support = support

    def accept(self, frames):
        # Each decoder update consumes only the newly arrived frames.
        if self.decoder is not None:
            self.decoder.accept(frames)
        left = self.left.advance(frames)
        right = self.right.advance(frames)
        if left is None:
            assert right is None
            return None
        z, index = proposals(left[None], right[None], self.rule.mix, False)
        floor = self.rule.final if self.ending else self.rule.draft
        main = estimates(gate(z, index, floor))[0]
        if not self.ending or main.key is None:
            return main
        # Validate the same complete plan against the channel head alone.
        test = left.copy()
        test[-2:] = right[-2:]
        if self.decoder is not None:
            lexical = self.support.logits(self.decoder.text)
            test[-2:] = 0.6 * right[-2:] + 0.4 * lexical
        other = estimates(test[None])[0]
        if other.key != main.key or other.score < 0.33 or other.support < 0.8:
            return replace(main, support=0.0)
        return main
