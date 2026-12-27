"""Optional, private startup cache for *fixed* Qwen3 instruction prefixes.

Use only with the pinned llama-cpp-python version and a trusted directory.
Native KV bytes are local build artifacts. No pickle, scores, request tokens,
audio or generations are written. The digest detects accidental corruption.
"""
from ctypes import c_uint8
from hashlib import file_digest, sha256
import json
import os
from pathlib import Path
import stat
import sys
import tempfile

LIMIT = 512 * 1024 * 1024


def private(info, folder=False):
    return (info.st_uid == os.geteuid() and not (info.st_mode & 0o077)
            and (stat.S_ISDIR(info.st_mode) if folder else
                 stat.S_ISREG(info.st_mode) and info.st_nlink == 1))


class Cache:
    def __init__(self, directory, model, threads, version):
        self.hits = 0
        self.root = None
        if not directory:
            return
        if os.name != "posix" or not hasattr(os, "O_NOFOLLOW"):
            raise ValueError("The optional prefix cache requires a private POSIX directory")
        root = Path(directory)
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        if not private(root.lstat(), folder=True):
            raise ValueError("Use an owner-only prefix directory (mode 0700)")
        self.root = root
        # The local GGUF is a trusted, immutable installation. Re-reading
        # several GB on each launch can cost more than loading both KV files.
        # Rehash when the file identity, size or nanosecond timestamps change.
        def stamp(info):
            fields = [info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns]
            return sha256(json.dumps(fields).encode()).hexdigest()

        with open(model, "rb") as file:
            signature = stamp(os.fstat(file.fileno()))
            digest = self.load(signature, ".id")
            self.reused_id = bool(digest and len(digest) == 32)
            if not self.reused_id:
                digest = file_digest(file, "sha256").digest()
                if signature != stamp(os.fstat(file.fileno())):
                    raise ValueError("The model changed during installation")
                self.save(signature, digest, ".id")
            self.model_id = digest.hex()
        self.config = [1, self.model_id, threads, version, sys.byteorder]

    def key(self, context, tokens):
        body = json.dumps([self.config, context, tokens], separators=(",", ":"))
        return sha256(body.encode()).hexdigest()

    def load(self, key, extension=".kv"):
        path = self.root / (key + extension)
        try:
            fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
            with os.fdopen(fd, "rb") as handle:
                info = os.fstat(fd)
                limit = 32 if extension == ".id" else LIMIT
                if not private(info) or not 64 < info.st_size <= limit + 64:
                    return None
                checksum = handle.read(64)
                data = bytearray(info.st_size - 64)
                if handle.readinto(data) != len(data):
                    return None
        except OSError:
            return None
        digest = sha256(key.encode())
        digest.update(data)
        return data if checksum == digest.hexdigest().encode() else None

    def save(self, key, data, extension=".kv"):
        # A crashed writer cannot leave a partial entry for another process.
        digest = sha256(key.encode())
        digest.update(data)
        with tempfile.NamedTemporaryFile(dir=self.root, delete=False) as f:
            tmp = Path(f.name)
            try:
                f.write(digest.hexdigest().encode())
                f.write(data)
                f.close()
                os.replace(tmp, self.root / (key + extension))
            finally:
                tmp.unlink(missing_ok=True)


class Prefix:
    """Keep just sequence 0, never the full logits matrix. Every completion
    evaluates at least the chat delimiter before requesting new logits."""

    def __init__(self, tokens, data):
        self.tokens, self.data = tokens, data

    def install(self, model):
        from llama_cpp import llama_state_seq_set_data
        context = model._ctx.ctx
        model.reset()
        if not model._ctx.kv_cache_seq_rm(-1, 0, -1):
            return False
        n = len(self.data)
        buf = (c_uint8 * n).from_buffer(self.data)
        if llama_state_seq_set_data(context, buf, n, 0) != n:
            return False
        model.input_ids[:len(self.tokens)] = self.tokens
        model.n_tokens = len(self.tokens)
        model._requires_eval = True
        return True

    @classmethod
    def build(cls, model, tokens, cache, keep):
        from llama_cpp import llama_state_seq_get_size, llama_state_seq_get_data
        key = cache.key(model.n_ctx(), tokens) if cache and cache.root else None
        if key:
            data = cache.load(key)
            if data:
                snapshot = cls(tokens, data)
                if snapshot.install(model):
                    cache.hits += 1
                    return snapshot if keep else None
        model.reset()
        model.eval(tokens)
        if not (key or keep):
            return None
        context = model._ctx.ctx
        n = llama_state_seq_get_size(context, 0)
        if not 0 < n <= LIMIT:
            raise ValueError("Unexpected KV size")
        data = bytearray(n)
        buf = (c_uint8 * n).from_buffer(data)
        if llama_state_seq_get_data(context, buf, n, 0) != n:
            raise ValueError("Failed to snapshot fixed prompt")
        if key:
            cache.save(key, data)
        return cls(tokens, data) if keep else None
