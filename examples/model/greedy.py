"""Optional greedy decoding for the pinned llama-cpp-python CPU runtime.

A grammar can rule out a high-scoring token. It cannot improve another
token's score. Ask whether the ordinary greedy winner is legal first. A
rejection runs the same grammar and greedy choice over the entire ranked
vocabulary. No candidate is accepted until after a grammar check.
"""
from ctypes import byref
from math import isfinite

import llama_cpp
import numpy as np

if llama_cpp.__version__ != "0.3.38":
    raise RuntimeError("Selective grammar checks require llama-cpp-python 0.3.38")

from llama_cpp._internals import LlamaSampler, LlamaTokenDataArray


def apply(chain, array):
    """Apply without advancing grammar state or repetition history."""
    items = array.candidates
    items.selected = -1
    llama_cpp.llama_sampler_apply(chain.sampler, byref(items))
    if not 0 <= items.selected < items.size:
        raise ValueError("No token selected")
    return items.data[items.selected]


class Selective:
    def __init__(self, model, size, rank, grammar):
        self.rank = rank
        self.mask = LlamaSampler()
        self.mask.add_grammar(model, grammar)
        self.mask.add_greedy()
        self.all = LlamaTokenDataArray(n_vocab=size)
        self.one = LlamaTokenDataArray(n_vocab=1)
        self.steps = self.retries = 0

    def select(self, logits):
        self.steps += 1
        self.all.copy_logits(logits)
        # Penalties adjust the full array in place. Greedy only sets its
        # selected index. Copy the winner so a failed check cannot modify it.
        top = apply(self.rank, self.all)
        self.one.candidates_data[0] = (top.id, top.logit, 0.0)
        self.one.candidates.sorted = False
        self.one.candidates.size = 1
        selected = apply(self.mask, self.one)
        if not isfinite(selected.logit):
            self.retries += 1
            selected = apply(self.mask, self.all)
        if not isfinite(selected.logit):
            raise ValueError("No legal token")
        token = selected.id
        self.rank.accept(token)
        self.mask.accept(token)
        return token

    def sample(self, ctx, idx):
        logits = ctx.get_logits_ith(idx)
        if not logits:
            raise ValueError("Missing logits")
        return self.select(np.ctypeslib.as_array(logits, shape=(self.all.n_vocab,)))


class SelectiveLlama(llama_cpp.Llama):
    def _init_sampler(self, **options):
        # This worker uses a greedy chain of penalties, grammar and argmax.
        # Sampling distributions and custom logit transforms are out of scope.
        if (options.get("temp") != 0 or not options.get("grammar") or
                options.get("logits_processor") is not None):
            return super()._init_sampler(**options)
        grammar = options.pop("grammar")
        return Selective(self._model, self._n_vocab, super()._init_sampler(**options), grammar)
