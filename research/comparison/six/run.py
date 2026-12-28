"""Collect timed UI receipts in Chromium. The same monotonic clock spans a whole attempt.

Commands:
  python3 run.py qwen --model MODEL.gguf --log DIRECTORY/qwen.jsonl --until 2027-01-01T00:00:00Z
  python3 run.py small --models DIRECTORY --log DIRECTORY/small.jsonl
  python3 run.py replay --source DIRECTORY/qwen.jsonl --log DIRECTORY/replay.jsonl
The Qwen deadline is an absolute UTC time. Logs append durable start and finish
records. --resume skips started cells, including failures. Never regenerate a
failed answer. A new replay reads raw answers and measures no generation.
"""

import argparse
import fcntl
import hashlib
import json
import os
import subprocess
import sys
from collections import deque
from datetime import UTC, datetime
from pathlib import Path
from queue import Empty, Queue
from threading import Thread
from time import perf_counter_ns as tick

from suite import (
    ARMS,
    HERE,
    PILOT,
    ROOT,
    SMALL,
    VERSION,
    WEIGHT_SHA,
    cases,
    loads,
    rotate,
    sha,
    verify,
)


def elapsed(start):
    return round((tick() - start) / 1e6, 3)


def stamp():
    return datetime.now(UTC).isoformat(timespec="milliseconds")


def dump(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


def records(path):
    with path.open(encoding="utf-8") as f:
        for line in f:
            yield json.loads(line)


def key(row):
    return row["id"], row["arm"]


class Worker:
    def __init__(self, models=None):
        command = ["node", str(HERE / "browser.mjs")]
        if models:
            command.append(str(models))
        self.child = subprocess.Popen(
            command,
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
            if self.info.pop("event") != "ready" or tuple(self.info["warmed"]) != ARMS:
                raise RuntimeError("Failed browser checks")
        except BaseException:
            self.close()
            raise

    def get(self, timeout):
        try:
            when, line = self.events.get(timeout=timeout)
        except Empty as e:
            raise TimeoutError("No renderer event") from e
        if line is None:
            raise RuntimeError("Browser process closed")
        return when, json.loads(line)

    def measure(self, req, start):
        self.child.stdin.write(dump(req) + "\n")
        self.child.stdin.flush()
        first = None
        while True:
            at, msg = self.get(20)
            kind = msg.pop("event")
            if (msg.pop("id"), msg.pop("arm")) != key(req):
                raise RuntimeError("Mismatched browser receipt")
            if kind == "first" and first is None:
                first = round((at - start) / 1e6, 3)
            elif kind == "complete":
                if msg["score"]["passed"] and first is None:
                    raise RuntimeError("Success without a browser event")
                return {
                    **msg,
                    "actionMs": first,
                    "checkedMs": round((at - start) / 1e6, 3),
                }
            else:
                raise RuntimeError("Out-of-order event")

    def close(self):
        self.child.stdin.close()
        try:
            code = self.child.wait(timeout=12)
        except subprocess.TimeoutExpired:
            self.child.kill()
            self.child.wait()
            raise
        self.thread.join(timeout=2)
        self.child.stdout.close()
        if code:
            raise RuntimeError(f"Browser worker exited with {code}")


class Qwen:
    def __init__(self, path):
        # Only the generation pass requires llama-cpp-python or a GGUF.
        from llama_cpp import Llama, __version__

        sys.path.insert(0, str(ROOT / "examples" / "model"))
        from prefix import Prefix
        from worker import prompt_tokens

        if __version__ != VERSION or sha(path) != WEIGHT_SHA:
            raise ValueError("Unexpected weights or CPU runtime")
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
            "version": __version__,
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

    def answer(self, arm, text, deadline):
        before = tick()
        prefix = self.prefixes[arm]
        llm = self.llm
        if not prefix.install(llm):
            raise RuntimeError("Failed to restore the exact prompt prefix")
        start = tick()
        incoming = llm.tokenize(text.encode(), add_bos=False, special=False)
        prompt = prefix.tokens + incoming + self.suffix
        assert len(prompt) + 320 < llm.n_ctx()
        raw, first, finish = "", None, None
        stream = llm.create_completion(
            prompt=prompt,
            max_tokens=320,
            stream=True,
            temperature=0,
            repeat_penalty=1.04,
            seed=23,
            stop=["<|im_end|>"],
        )
        try:
            for event in stream:
                choice = event["choices"][0]
                if choice["text"] and first is None:
                    first = elapsed(start)
                raw += choice["text"]
                if tick() >= deadline:
                    finish = "deadline"
                    break
                if elapsed(start) >= 240000:
                    finish = "timeout"
                    break
                finish = choice["finish_reason"]
        finally:
            stream.close()
        result = {
            "installMs": round((start - before) / 1e6, 3),
            "firstMs": first,
            "doneMs": elapsed(start),
            "finish": finish,
            "raw": raw,
        }
        return start, result

    def close(self):
        self.llm.close()


def assignments(goals, arms):
    return [(g["id"], name) for i, g in enumerate(goals) for name in rotate(i, arms)]


def run(args, log):
    def emit(event, **values):
        print(dump({"event": event, "utc": stamp(), **values}), file=log, flush=True)
        os.fsync(log.fileno())

    fingerprint = verify()
    goals = cases()
    tasks = {g["id"]: g for g in goals}
    if args.until:
        end = datetime.fromisoformat(args.until)
        if not end.tzinfo:
            raise ValueError("Use an explicit time zone")
        deadline = tick() + int((end - datetime.now(UTC)).total_seconds() * 1e9)
    else:
        deadline = None

    def remaining():
        return (deadline - tick()) / 1e9 if deadline is not None else float("inf")

    if remaining() <= 0:
        raise ValueError("Collection deadline passed")
    small = args.command == "small"
    replay = args.command == "replay"
    model = None
    source = {}
    if replay:
        histories = list(records(args.source))
        head = histories[0]
        assert head["lock"] == fingerprint and head["mode"] in ("qwen", "small")
        small = head["mode"] == "small"
        for row in histories:
            if row["event"] == "trial":
                assert key(row) not in source
                source[key(row)] = row
    arms = SMALL if small else ARMS
    schedule = assignments(goals, arms)
    if replay:
        assert not set(source).difference(schedule)
        schedule = [k for k in schedule if k in source]
    prior = list(records(args.log)) if args.resume else []
    started = [key(r) for r in prior if r["event"] == "begin"]
    if prior:
        if any(
            h["lock"] != fingerprint or h["mode"] != args.command
            for h in prior
            if h["event"] == "header"
        ):
            raise RuntimeError("Earlier run uses a different lock or mode")
        if started != schedule[: len(started)] or prior[-1]["event"] == "end":
            raise RuntimeError("Cannot resume completed or inconsistent log")
    # Use only signed-off small predictor weights.
    if small and not args.models:
        raise ValueError("--models must point to the unpacked weights")
    browser = Worker(args.models if small else None)
    try:
        if args.command == "qwen":
            model = Qwen(args.model)
        emit(
            "header",
            mode=args.command,
            lock=fingerprint,
            until=args.until,
            renderer=browser.info,
            model=model.info if model else None,
            source=sha(args.source) if replay else None,
            resume=len(started),
        )
        print(stamp(), "ready", args.command, len(schedule), flush=True)
        batches = deque(maxlen=8)
        count = len(started)
        for index, (gid, name) in enumerate(schedule[count:], count):
            if remaining() <= 0:
                break
            if index % len(arms) == 0:
                if (
                    model
                    and remaining()
                    < ((sum(batches) / len(batches)) if batches else 240) + 10
                ):
                    break
                group_start = tick()
            elif index == count:
                group_start = None
            meta = {"id": gid, "arm": name}
            emit("begin", **meta)
            if model:
                start, gen = model.answer(name, tasks[gid]["text"], deadline)
                req = {**meta, "raw": gen["raw"], "finish": gen["finish"]}
            elif replay and not small:
                original = source[gid, name]
                gen = {"raw": original["raw"], "finish": original["finish"]}
                req = {**meta, **gen}
                start = tick()
            else:
                gen = {}
                req = meta
                start = tick()
            receipt = browser.measure(req, start)
            if model:
                gen["retokenized"] = len(
                    model.llm.tokenize(
                        gen["raw"].encode(), add_bos=False, special=False
                    )
                )
            raw = receipt.get("raw", gen.get("raw"))
            if replay:
                original = source[gid, name]
                gen["sameRaw"] = raw == original["raw"]
                gen["sameScore"] = receipt["score"] == original["score"]
                gen["sameObservation"] = receipt["row"] == original["row"]
            emit(
                "trial",
                **meta,
                **gen,
                **receipt,
                sha256=hashlib.sha256(raw.encode()).hexdigest(),
            )
            count += 1
            if count % len(arms) == 0:
                if group_start is not None:
                    batches.append(elapsed(group_start) / 1000)
                if batches:
                    mean = sum(batches) / len(batches)
                    print(
                        stamp(),
                        count // len(arms),
                        "groups complete, rolling seconds",
                        round(mean, 1),
                        "ETA minutes",
                        round((len(schedule) - count) / len(arms) * mean / 60, 1),
                        flush=True,
                    )
        emit(
            "end", started=count, planned=len(schedule), complete=count == len(schedule)
        )
    finally:
        browser.close()
        if model:
            model.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["qwen", "small", "replay"])
    parser.add_argument("--model", type=Path)
    parser.add_argument("--models", type=Path)
    parser.add_argument("--until")
    parser.add_argument("--source", type=Path)
    parser.add_argument("--log", type=Path, required=True)
    parser.add_argument("--resume", action="store_true")
    a = parser.parse_args()
    if a.command == "qwen" and not (a.model and a.until):
        parser.error("Supply Qwen --model and --until")
    if a.command == "replay" and not a.source:
        parser.error("Provide --source")
    if a.resume and not a.log.is_file():
        parser.error("Resume an existing log only")
    with a.log.open("a" if a.resume else "x", encoding="utf-8") as file:
        fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(a, file)


if __name__ == "__main__":
    main()
