"""One speaker at a time. Push PCM as it arrives, then signal stop exactly once."""

import json
import subprocess
from pathlib import Path
from time import perf_counter_ns

import numpy as np
from head import Head
from zipstream import ZipStream

HERE = Path(__file__).resolve().parent


class Engine:
    def __init__(self, model_dir, *, direct_only=False):
        self.encoder = ZipStream(model_dir, decode=not direct_only)
        self.head = Head(HERE / "model/direct.npz")
        self.node = subprocess.Popen(
            ["node", HERE / "runtime.mjs"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )
        self.call(mode="begin")

    def call(self, **data):
        self.node.stdin.write(json.dumps(data, ensure_ascii=False) + "\n")
        response = self.node.stdout.readline()
        if not response:
            raise RuntimeError("Planner stopped")
        return json.loads(response)

    def start(self, mode="direct"):
        if mode not in ["direct", "text", "matched", "public"]:
            raise ValueError("Unknown mode")
        if mode in ("text", "public"):
            self.call(mode="begin", planner=mode)
        return Turn(self, mode)

    def close(self):
        self.node.stdin.close()
        try:
            self.node.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self.node.kill()
            self.node.wait()
        self.node.stdout.close()


class Turn:
    def __init__(self, engine, mode):
        self.engine = engine
        self.mode = mode
        self.direct = mode == "direct"
        self.audio = engine.encoder.stream(decode=not self.direct)
        self.pool = engine.head.stream() if self.direct else None
        self.ms = self.active = 0
        self.head_ms = self.plan_ms = 0.0
        self.last = None
        self.app = {"source": None, "slots": None}

    def accept(self, pcm):
        frames = self.audio.accept(pcm)
        self.ms += 80
        if np.max(np.abs(np.frombuffer(pcm, "<i2").astype(np.int32))) >= 164:
            self.active += 1
        return self.update(frames, False) if len(frames) else None

    def finish(self):
        return self.update(self.audio.finish(), True)

    def update(self, frames, final):
        start = perf_counter_ns()
        confidence = None
        if self.direct:
            key, confidence = self.pool.accept(frames, final)
            # Digital silence and a single click must not produce an app.
            if self.active < 3:
                key = None
            self.head_ms += (perf_counter_ns() - start) / 1e6
            data = {"key": key}
        else:
            key = self.audio.text or None
            data = {"text": self.audio.text}
        if key != self.last or (final and not self.direct):
            start = perf_counter_ns()
            if key is None:
                self.app = {"source": None, "slots": None}
            else:
                self.app = self.engine.call(mode=self.mode, final=final, **data)
            self.last = key
            self.plan_ms += (perf_counter_ns() - start) / 1e6
        return dict(
            **self.app,
            final=final,
            audioMs=self.ms,
            transcript=None if self.direct else self.audio.text,
            confidence=confidence,
            prediction=key if self.direct else None,
        )
