"""Secondary three-input study. Use a fresh output file, no retries.

Generate only after the primary log closes, with a hard ceiling below one hour.
A replay consumes the original replies and checks three other renderers offline.
"""

import argparse
import hashlib
import json
import os
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path
from queue import Queue
from threading import Thread
from time import perf_counter_ns as tick

from protocol import ARMS, HERE, PILOT, check_lock, loads, sha
from run import Qwen, Worker, assignments, dump, elapsed, key, records, stamp
from stats import summarize
from suite import ROOT, VERSION, WEIGHT_SHA


class Browser(Worker):
    """Use this study's three-input DOM worker with the original event clock."""

    def __init__(self):
        self.child = subprocess.Popen(
            ["node", str(HERE / "browser.mjs")],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            encoding="utf-8",
            bufsize=1,
        )
        self.events = Queue()

        def pump():
            for line in self.child.stdout:
                self.events.put((tick(), line))
            self.events.put((tick(), None))

        self.thread = Thread(target=pump, daemon=True)
        self.thread.start()
        try:
            _, self.info = self.get(75)
            assert (
                self.info.pop("event") == "ready" and tuple(self.info["warmed"]) == ARMS
            )
        except BaseException:
            self.close()
            raise


class Decoder(Qwen):
    """Same model, prefix cache, sampling, time stamps and output limits."""

    def __init__(self, path):
        from llama_cpp import Llama, __version__

        sys.path.insert(0, str(ROOT / "examples" / "model"))
        from prefix import Prefix
        from worker import prompt_tokens

        assert __version__ == VERSION and sha(path) == WEIGHT_SHA
        start = tick()
        self.llm = llm = Llama(
            model_path=str(path),
            n_threads=2,
            n_threads_batch=2,
            n_gpu_layers=0,
            n_ctx=2048,
            seed=23,
            verbose=False,
        )
        assert llm.metadata["general.architecture"] == "qwen3"
        self.info = {
            "weights": WEIGHT_SHA,
            "version": VERSION,
            "loadMs": elapsed(start),
            "prefixes": {},
        }
        self.suffix = llm.tokenize(
            b"<|im_end|>\n<|im_start|>assistant\n", add_bos=False, special=True
        )
        self.prefixes = {}
        pilot = loads(PILOT)
        for name, (syntax, example) in pilot["formats"].items():
            start = tick()
            system = "\n".join(
                [
                    pilot["instruction"],
                    syntax,
                    "Example request:",
                    pilot["example"],
                    "Example answer:",
                    example,
                ]
            )
            tokens = prompt_tokens(llm, system)
            self.prefixes[name] = Prefix.build(llm, tokens, None, True)
            self.info["prefixes"][name] = {
                "tokens": len(tokens),
                "setupMs": elapsed(start),
                "sha256": hashlib.sha256(system.encode()).hexdigest(),
            }


def collect(a, deadline):
    lock = check_lock()
    goals = loads(HERE / "goals.json")
    schedule = assignments(goals, ARMS)
    requests = {g["id"]: g["text"] for g in goals}
    model = None
    source = {}
    if a.replay:
        history = list(records(a.replay))
        assert history[0]["mode"] == "generate" and history[0]["lock"] == lock
        for item in history:
            if item["event"] == "trial":
                assert key(item) not in source
                source[key(item)] = item
        assert list(source) == schedule[: len(source)]
        schedule = list(source)
    else:
        proof = summarize(a.primary)
        assert (
            proof["mode"] == "qwen"
            and proof["matchedGoals"] == 48
            and not proof["missing"]
        )
    if a.log.exists():
        raise FileExistsError(a.log)
    browser = Browser()
    try:
        if not a.replay:
            assert sha(a.controls) == sha(HERE / "controls.json")
            assert json.loads(a.controls.read_bytes()) == {
                "checked": 168,
                "failed": 0,
                "environment": browser.info["environment"],
            }
            model = Decoder(a.model)
        with a.log.open("x", encoding="utf-8") as log:

            def emit(event, **data):
                print(
                    dump({"event": event, "utc": stamp(), **data}), file=log, flush=True
                )
                os.fsync(log.fileno())

            emit(
                "header",
                mode="replay" if a.replay else "generate",
                lock=lock,
                source=sha(a.replay or a.primary),
                renderer=browser.info,
                model=model.info if model else None,
            )
            print(stamp(), "ready", len(schedule), flush=True)
            count = 0
            batches = []
            for i, (gid, arm) in enumerate(schedule):
                if model and tick() >= deadline:
                    break
                if i % len(ARMS) == 0:
                    mean = sum(batches[-6:]) / len(batches[-6:]) if batches else 180
                    if model and (deadline - tick()) / 1e9 < mean + 10:
                        break
                    group_start = tick()
                meta = {"id": gid, "arm": arm}
                emit("begin", **meta)
                gen = {}
                try:
                    if model:
                        start, gen = model.answer(arm, requests[gid], deadline)
                    else:
                        original = source[gid, arm]
                        gen = {k: original[k] for k in ("raw", "finish")}
                        start = tick()
                    req = {
                        **meta,
                        "raw": gen["raw"],
                        "finish": gen["finish"],
                        "transfer": bool(a.replay),
                    }
                    receipt = browser.measure(req, start)
                    if model:
                        gen["retokenized"] = len(
                            model.llm.tokenize(
                                gen["raw"].encode(), add_bos=False, special=False
                            )
                        )
                    else:
                        gen["sameScore"] = receipt["score"] == original["score"]
                        gen["sameObservation"] = receipt["row"] == original["row"]
                except Exception as exc:
                    emit(
                        "end",
                        trials=count,
                        planned=len(schedule),
                        complete=False,
                        failure=type(exc).__name__,
                        unfinished={**meta, **gen},
                    )
                    raise
                emit(
                    "trial",
                    **meta,
                    **gen,
                    **receipt,
                    sha256=hashlib.sha256(gen["raw"].encode()).hexdigest(),
                )
                count += 1
                if count % len(ARMS) == 0:
                    batches.append(elapsed(group_start) / 1e3)
                    print(
                        stamp(),
                        count // len(ARMS),
                        "groups",
                        round(batches[-1], 1),
                        "s",
                        flush=True,
                    )
            emit(
                "end",
                trials=count,
                planned=len(schedule),
                complete=count == len(schedule),
                failure=None if count == len(schedule) else "time_budget",
            )
    finally:
        browser.close()
        if model:
            model.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--log", type=Path, required=True)
    p.add_argument("--model", type=Path)
    p.add_argument("--primary", type=Path)
    p.add_argument("--controls", type=Path)
    p.add_argument("--replay", type=Path)
    p.add_argument("--until")
    a = p.parse_args()
    if a.replay:
        collect(a, None)
    else:
        if not all((a.model, a.primary, a.until, a.controls)):
            p.error("Require model, primary log, controls and UTC cutoff")
        remaining = (
            datetime.fromisoformat(a.until) - datetime.now(UTC)
        ).total_seconds()
        if remaining < 75 * 60:
            raise TimeoutError("Reserve 75 minutes before the generation cutoff")
        # Leave one minute of the secondary budget for the final DOM observation and shutdown.
        collect(a, tick() + 3540 * 1_000_000_000)
