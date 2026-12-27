"""Optional local microphone adapter. A single loopback user, no cloud fallback."""
import argparse
import asyncio
import json
import os
import re
from pathlib import Path

from aiohttp import WSMsgType, web

# Vosk's CPU builds can include OpenBLAS. Keep the small streaming matrix
# operations on one worker instead of competing with the browser for cores.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
import vosk

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent.parent / "public"
RATE = 16000
BLOCK = 1280
MAX_BLOCKS = 250  # 20 seconds
TYPES = {"html": "text/html", "js": "text/javascript", "css": "text/css",
         "svg": "image/svg+xml", "webp": "image/webp"}


def decode(recognizer, data):
    if data is None:
        return True, json.loads(recognizer.FinalResult())["text"]
    if recognizer.AcceptWaveform(data):
        return True, json.loads(recognizer.Result())["text"]
    return False, json.loads(recognizer.PartialResult())["partial"]


def create_app(model, refine=None):
    active = asyncio.Lock()

    def local_host(request):
        port = request.transport.get_extra_info("sockname")[1]
        expected = f"127.0.0.1:{port}"
        if request.headers.get("Host") != expected:
            raise web.HTTPForbidden()
        return expected

    async def stream(request):
        host = local_host(request)
        if request.headers.get("Origin") != f"http://{host}":
            raise web.HTTPForbidden()
        if active.locked():
            raise web.HTTPConflict()
        async with active:
            socket = web.WebSocketResponse(max_msg_size=4096, compress=False)
            await socket.prepare(request)
            try:
                async with asyncio.timeout(60 if refine else 30):
                    recognizer = await asyncio.to_thread(vosk.KaldiRecognizer, model, RATE)
                    await socket.send_json({"ready": True})
                    previous = ""
                    confirmed = []
                    continuous = request.query.get("continuous") == "1"
                    audio = bytearray()

                    async def finish(text):
                        if refine and audio:
                            # Let the same in-browser planner accept Vosk now
                            # or ask for another pass. No reference is sent.
                            await socket.send_json({"candidate": text})
                            for _ in range(MAX_BLOCKS + 2):
                                answer = await socket.receive(timeout=5)
                                if answer.type == WSMsgType.BINARY:
                                    continue  # last in-flight microphone blocks
                                if answer.type != WSMsgType.TEXT:
                                    return
                                if answer.data == "finish":
                                    continue
                                if answer.data == "refine":
                                    try:
                                        better = await asyncio.to_thread(refine, bytes(audio))
                                        if better and len(better) <= 2000:
                                            text = better
                                    except (ValueError, RuntimeError):
                                        pass
                                elif answer.data != "accept":
                                    await socket.close(code=1008)
                                    return
                                break
                        await socket.send_json({"text": text, "final": True})

                    def combine(tail):
                        return ". ".join(s for s in confirmed + [tail.strip()] if s)

                    for _ in range(MAX_BLOCKS):
                        message = await socket.receive(timeout=6)
                        if message.type == WSMsgType.TEXT and message.data == "finish":
                            break
                        if message.type != WSMsgType.BINARY or len(message.data) != BLOCK * 2:
                            await socket.close(code=1008)
                            return socket
                        if refine:
                            audio.extend(message.data)
                        final, text = await asyncio.to_thread(decode, recognizer, message.data)
                        if continuous:
                            if final:
                                if text.strip():
                                    confirmed.append(text.strip())
                                text = ""
                                final = False
                            text = combine(text)
                        if final:
                            await finish(text)
                            return socket
                        if text != previous:
                            await socket.send_json({"text": text, "final": final})
                            previous = text
                    _, text = await asyncio.to_thread(decode, recognizer, None)
                    await finish(combine(text))
            except (TimeoutError, ConnectionError):
                await socket.close(code=1011)
            finally:
                await socket.close()
            return socket

    async def static(request):
        host = local_host(request)
        name = request.match_info.get("name", "index.html")
        headers = {
            "Content-Security-Policy": (
                "default-src 'self'; object-src 'none'; frame-ancestors 'none'; "
                "base-uri 'none'; form-action 'self'; connect-src 'self' ws://" + host
            ),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        }
        if name == "config":
            return web.json_response({"ai": False}, headers=headers)
        if not re.fullmatch(r"[a-zA-Z0-9_-]+\.(js|html|css|webp|svg)", name):
            raise web.HTTPNotFound()
        root = HERE if name in ("local.js", "pcm.js") else PUBLIC
        path = root / name
        if not path.is_file():
            raise web.HTTPNotFound()
        content = path.read_bytes()
        if name == "index.html":
            content = content.replace(b'<html lang="ko">', b'<html lang="ko" data-local-voice>')
            content = content.replace(b"</head>", b'<script src="./local.js"></script></head>')
        return web.Response(body=content, content_type=TYPES[path.suffix[1:]], headers=headers)

    app = web.Application(client_max_size=4096)
    app.router.add_get("/speech", stream)
    app.router.add_get("/", static)
    app.router.add_get("/{name}", static)
    return app


async def run(model_path, port, second_pass=None, language="ko"):
    vosk.SetLogLevel(-1)
    model = vosk.Model(str(model_path))
    refine = None
    if second_pass:
        from refine import refiner
        refine = refiner(second_pass, language)
    runner = web.AppRunner(create_app(model, refine), access_log=None, shutdown_timeout=2)
    await runner.setup()
    try:
        await web.TCPSite(runner, "127.0.0.1", port).start()
        print(f"http://127.0.0.1:{runner.addresses[0][1]}", flush=True)
        await asyncio.Event().wait()
    finally:
        await runner.cleanup()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--port", type=int, default=3000)
    parser.add_argument("--refine", type=Path, help="Optional local faster-whisper model directory")
    parser.add_argument("--language", choices=("ko", "en"), default="ko")
    args = parser.parse_args()
    if not args.model.is_dir():
        parser.error("Pass an extracted Vosk model directory")
    try:
        asyncio.run(run(args.model, args.port, args.refine, args.language))
    except KeyboardInterrupt:
        pass
