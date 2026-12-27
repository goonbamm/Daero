"""No LLM installation required. Only synthetic byte buffers and tokens."""
from contextlib import contextmanager
from pathlib import Path
import os
import sys
import tempfile
from types import SimpleNamespace
from unittest import main, TestCase, skipUnless
from unittest.mock import patch
from prefix import Cache, Prefix


class Fake:
    def __init__(self):
        self._ctx = SimpleNamespace(ctx=1, kv_cache_seq_rm=lambda *a: True)
        self.input_ids = [0] * 260
        self._requires_eval = False
        self.n_tokens = 0
        self.evals = 0

    def reset(self):
        self.n_tokens = 0

    def eval(self, tokens):
        self.input_ids[:len(tokens)] = tokens
        self.n_tokens = len(tokens)
        self.evals += 1

    @staticmethod
    def n_ctx():
        return 256


@contextmanager
def fake_runtime():
    def get(_ctx, data, size, _seq):
        data[:] = b"prototype"
        return size

    def restore(_ctx, data, size, _seq):
        return size if bytes(data) == b"prototype" else 0
    llm = SimpleNamespace(llama_state_seq_get_size=lambda *_: 9,
                          llama_state_seq_get_data=get, llama_state_seq_set_data=restore)
    with patch.dict(sys.modules, llama_cpp=llm):
        yield


@skipUnless(os.name == "posix", "disk cache is POSIX only")
class CacheTest(TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.weight = self.root / "tiny"
        self.weight.write_bytes(b"demo weights")
        self.dir = self.root / "cache"
        self.cache = Cache(self.dir, self.weight, 2, "engine")
        self.key = self.cache.key(256, [1, 3])

    def test_private_only(self):
        self.dir.chmod(0o755)
        with self.assertRaises(ValueError):
            Cache(self.dir, self.weight, 2, "engine")
        self.dir.chmod(0o700)
        alias = self.root / "alias"
        alias.symlink_to(self.dir)
        with self.assertRaises(ValueError):
            Cache(alias, self.weight, 2, "engine")

    def test_configuration_and_weights_are_bound(self):
        self.assertFalse(self.cache.reused_id)
        self.assertNotEqual(self.key, self.cache.key(256, [3, 1]))
        self.assertNotEqual(self.key, self.cache.key(1024, [1, 3]))
        changed = Cache(self.dir, self.weight, 2, "new")
        self.assertTrue(changed.reused_id)
        self.assertNotEqual(self.key, changed.key(256, [1, 3]))
        self.weight.write_bytes(b"other")
        changed = Cache(self.dir, self.weight, 2, "engine")
        self.assertFalse(changed.reused_id)
        self.assertNotEqual(self.key, changed.key(256, [1, 3]))

    def test_corrupt_insecure_or_linked_entries_are_misses(self):
        self.assertIsNone(self.cache.load(self.key))
        self.cache.save(self.key, b"hello")
        path = self.dir / (self.key + ".kv")
        self.assertEqual(b"hello", self.cache.load(self.key))
        path.chmod(0o644)
        self.assertIsNone(self.cache.load(self.key))
        path.chmod(0o600)
        path.write_bytes(path.read_bytes()[:-1] + b"w")
        self.assertIsNone(self.cache.load(self.key))
        path.unlink()
        path.symlink_to(self.weight)
        self.assertIsNone(self.cache.load(self.key))

    def test_reinstall_only_static_prefix_and_require_fresh_logits(self):
        model = Fake()
        with fake_runtime():
            previous = Prefix.build(model, [1, 3], self.cache, keep=True)
            self.assertEqual(model.evals, 1)
            model.eval([1, 3, 29, 37])
            self.assertTrue(previous.install(model))
            self.assertEqual(model.n_tokens, 2)
            self.assertTrue(model._requires_eval)
            restart = Fake()
            Prefix.build(restart, [1, 3], self.cache, keep=False)
            self.assertEqual(restart.evals, 0)
            self.assertEqual(restart.n_tokens, 2)
            self.assertEqual(restart.input_ids[:2], [1, 3])
            self.assertEqual(self.cache.hits, 1)
            self.assertEqual(len(list(self.dir.glob("*.kv"))), 1)
            Prefix.build(restart, [1, 7], self.cache, keep=False)
            self.assertEqual(restart.evals, 1)


if __name__ == "__main__":
    main()
