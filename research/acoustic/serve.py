"""Loopback microphone demo. One live turn, no audio or transcript logging."""

import argparse
import asyncio
import os
import sys
import wave
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from pathlib import Path

from aiohttp import WSCloseCode, WSMsgType, web

# Import the NumPy head only after setting CPU defaults for this CLI.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
os.environ.setdefault("MKL_NUM_THREADS", "1")
os.environ.setdefault("OMP_NUM_THREADS", "1")

from stream import Engine
from zipstream import BLOCK, RATE

HOST = "127.0.0.1"
MAX_BLOCKS = 15 * RATE // BLOCK
HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / "public"
sys.path.insert(0, str(HERE / "incremental"))
from live import Staged

# Only the renderer dependency graph is available. Never mount the repo.
ASSETS = (
    "expr.js",
    "formula.js",
    "icons.js",
    "landscape.js",
    "program-view.js",
    "program.js",
    "question-review.js",
    "schema.js",
    "widgets.js",
    "widgets.css",
    "logo.svg",
    "valley.webp",
)


def files(example, *, checkup=False):
    paths = {"/": HERE / "web/index.html"}
    for name in ("app.js", "stage.js", "style.css", "pcm.js", "endpoint.js"):
        paths["/" + name] = HERE / "web" / name
    for name in ASSETS:
        paths["/public/" + name] = PUBLIC / name
    if checkup:
        paths["/check"] = paths["/"]
        paths["/check.js"] = HERE / "selfcheck/check.js"
        paths["/check.css"] = HERE / "selfcheck/check.css"
        paths["/grade.mjs"] = HERE / "grade.mjs"
    if example is not None:
        with wave.open(str(example), "rb") as wav:
            if (
                wav.getnchannels() != 1
                or wav.getsampwidth() != 2
                or wav.getframerate() != RATE
                or not 0 < wav.getnframes() <= 14 * RATE
            ):
                raise ValueError("Expected a mono 16 kHz PCM16 WAV of up to 14 seconds")
        paths["/example.wav"] = example
    return paths


@web.middleware
async def local(request, handler):
    port = request.transport.get_extra_info("sockname")[1]
    host = HOST if port == 80 else f"{HOST}:{port}"
    # Navigations and same-origin file reads can omit Origin. A browser's
    # WebSocket handshake always supplies it. Reject ambiguous headers too.
    origin = request.headers.getall("Origin", [])
    if (
        request.headers.getall("Host", []) != [host]
        or (origin and origin != ["http://" + host])
        or request.headers.get("Sec-Fetch-Site", "none") not in ("none", "same-origin")
    ):
        raise web.HTTPForbidden()
    request["host"] = host
    return await handler(request)


def create_app(
    model_dir,
    example=None,
    *,
    idle=10,
    head=None,
    agreement=False,
    scope=False,
    checkup=False,
):
    if sum(map(bool, (head, agreement, scope, checkup))) > 1:
        raise ValueError("Select one staged model")
    app = web.Application(middlewares=[local], client_max_size=4096)
    paths = files(example, checkup=checkup)
    engine = run = active = staged = paired = None

    async def resources(app):
        nonlocal engine, run, staged, paired
        with ThreadPoolExecutor(max_workers=1) as worker:
            run = partial(asyncio.get_running_loop().run_in_executor, worker)
            if scope or checkup:
                from scope.scope_model import Scope

                staged = await run(Scope)
                if checkup:
                    from selfcheck.paired import Paired

                    paired = await run(Paired, staged)
            elif agreement:
                from agreement.consensus import Consensus

                staged = await run(Consensus)
            else:
                staged = await run(Staged, head) if head else await run(Staged)
            engine = await run(Engine, model_dir)
            try:
                yield
            finally:
                await run(engine.close)
                engine = run = None

    async def shutdown(app):
        if active is not None and active.prepared:
            await active.close(code=WSCloseCode.GOING_AWAY)

    async def static(request):
        headers = {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Cross-Origin-Resource-Policy": "same-origin",
            "Content-Security-Policy": (
                "default-src 'self'; object-src 'none'; frame-ancestors 'none'; "
                "base-uri 'none'; form-action 'none'; connect-src 'self' ws://"
                + request["host"]
            ),
        }
        return web.FileResponse(paths[request.path], headers=headers)

    async def stream(request):
        nonlocal active
        if "Origin" not in request.headers:
            raise web.HTTPForbidden()
        mode = request.query.get("mode")
        allowed = ("staged", "direct", "text") + (("paired",) if checkup else ())
        if len(request.query) != 1 or mode not in allowed:
            raise web.HTTPBadRequest()
        if active is not None:
            raise web.HTTPConflict()
        # Reserve before awaiting the handshake. Only the worker may touch
        # the shared Zipformer sessions and the planner's line protocol.
        ws = web.WebSocketResponse(
            compress=False, max_msg_size=2 * BLOCK + 1, timeout=1
        )
        code = WSCloseCode.OK
        active = ws
        try:
            await ws.prepare(request)
            if mode == "paired":
                turn = await run(paired.start, engine)
            elif mode == "staged":
                turn = await run(staged.start, engine)
            else:
                turn = await run(engine.start, mode)
            await ws.send_json({"ready": True})
            count = 0
            while not ws.closed:
                # Control frames must not extend the wait for the next block.
                msg = await asyncio.wait_for(ws.receive(), timeout=idle)
                if msg.type == WSMsgType.TEXT and msg.data == "stop":
                    await ws.send_json(await run(turn.finish))
                    break
                if msg.type not in (WSMsgType.TEXT, WSMsgType.BINARY):
                    break  # closed or cancelled: discard, never commit
                if (
                    msg.type != WSMsgType.BINARY
                    or len(msg.data) != 2 * BLOCK
                    or count >= MAX_BLOCKS
                ):
                    await ws.send_json({"error": "invalid input or duration"})
                    code = WSCloseCode.POLICY_VIOLATION
                    break
                count += 1
                packet = await run(turn.accept, msg.data)
                if packet is not None:
                    await ws.send_json(packet)
        except TimeoutError:
            code = WSCloseCode.POLICY_VIOLATION
        except ConnectionError:
            pass
        except web.HTTPException:
            raise
        except Exception:  # noqa: BLE001
            # Keep input, planner output and internal paths out of error responses.
            code = WSCloseCode.INTERNAL_ERROR
        finally:
            try:
                if mode == "paired" and run is not None:
                    # Clear the in-memory text planner even after cancellation.
                    await run(partial(engine.call, mode="begin"))
            finally:
                active = None
                if ws.prepared:
                    await ws.close(code=code)
        return ws

    app.cleanup_ctx.append(resources)
    app.on_shutdown.append(shutdown)
    for path in paths:
        app.router.add_get(path, static)
    app.router.add_get("/stream", stream, allow_head=False)
    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_dir", type=Path)
    parser.add_argument(
        "--example", type=Path, help="Optional local mono 16 kHz PCM16 WAV (up to 14 s)"
    )
    parser.add_argument("--port", type=int, default=8787)
    profiles = parser.add_mutually_exclusive_group()
    profiles.add_argument(
        "--head", type=Path, help="Optional local incremental checkpoint directory"
    )
    profiles.add_argument(
        "--agreement", action="store_true", help="Use the two-head agreement profile"
    )
    profiles.add_argument(
        "--scope",
        action="store_true",
        help="Check extra acoustic constraints before executing",
    )
    profiles.add_argument(
        "--checkup",
        action="store_true",
        help="Enable the local three-way speech check at /check",
    )
    args = parser.parse_args()
    web.run_app(
        create_app(
            args.model_dir,
            args.example,
            head=args.head,
            agreement=args.agreement,
            scope=args.scope,
            checkup=args.checkup,
        ),
        host=HOST,
        port=args.port,
        access_log=None,
    )
