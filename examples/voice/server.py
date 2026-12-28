"""Optional local microphone adapter. A single loopback user, no cloud fallback."""
import argparse
import asyncio
import json
import os
import re
from array import array
from pathlib import Path
import sys

from aiohttp import WSMsgType, web

# Vosk's CPU builds can include OpenBLAS. Keep the small streaming matrix
# operations on one worker instead of competing with the browser for cores.
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent.parent / "public"
RATE = 16000
BLOCK = 1280
MAX_BLOCKS = 250  # 20 seconds
TYPES = {"html": "text/html", "js": "text/javascript", "css": "text/css",
         "svg": "image/svg+xml", "webp": "image/webp"}


def voiced(data):
    """Only used for a short grace period after a Vosk boundary."""
    pcm = array("h", data)
    if sys.byteorder != "little":
        pcm.byteswap()
    return any(abs(x) > 327 for x in pcm)


def preview_due(blocks, attempts):
    # Keep capacity for a long second clause. At most one decoder runs
    # and there is no backlog if it misses a scheduled opportunity.
    interval = 4 if blocks <= 58 else 6
    return 14 <= blocks <= 134 and attempts < 22 and (blocks - 14) % interval == 0


def decode(recognizer, data):
    if data is None:
        return True, json.loads(recognizer.FinalResult())["text"]
    if recognizer.AcceptWaveform(data):
        return True, json.loads(recognizer.Result())["text"]
    return False, json.loads(recognizer.PartialResult())["partial"]


def create_app(model, refine=None, transducer=False, review=None, early=False, tail=None,
               rank_words=None, drafts=False):
    if drafts and not tail:
        raise ValueError("Draft previews require a tail projection")
    if rank_words and not review:
        raise ValueError("Word scoring requires an independent review")
    if tail and not transducer:
        raise ValueError("Tail previews require a streaming Zipformer")
    if early and not (review and transducer):
        raise ValueError("Early hypotheses require streaming and offline Zipformer models")
    active = asyncio.Lock()

    def start():
        if transducer:
            from zipformer import Stream
            return Stream(model).decode
        import vosk
        engine = vosk.KaldiRecognizer(model, RATE)
        return lambda block: decode(engine, block)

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
            preview = pending = attempt = None
            try:
                async with asyncio.timeout(60 if refine else 30):
                    recognize = await asyncio.to_thread(start)
                    await socket.send_json({"ready": True})
                    previous = ""
                    confirmed = []
                    continuous = request.query.get("continuous") == "1"
                    audio = bytearray()
                    quiet = MAX_BLOCKS
                    grace = 0
                    last_sound = 0
                    closing = False
                    pause_preview = early and not continuous and getattr(review, 'on_pause', False)
                    reviews = 0
                    previews = 0
                    probe = tail() if tail and not continuous else None
                    latest = ""
                    branches = 0

                    async def project(pcm):
                        nonlocal probe, latest
                        try:
                            guess = await asyncio.to_thread(probe, pcm)
                        except Exception:
                            # The optional decoder cannot end the recording.
                            probe = None
                            return
                        age = (len(audio) - len(pcm)) // (BLOCK * 2)
                        if (not guess or guess == latest or len(guess) > 2000 or
                                age > 4 or socket.closed):
                            return
                        latest = guess
                        try:
                            await socket.send_json({"tail": guess})
                        except ConnectionError:
                            pass

                    def stop_previews():
                        for task in (preview, pending):
                            if task and not task.done():
                                task.cancel()

                    async def second_pass(pcm):
                        try:
                            return await asyncio.to_thread(review, pcm)
                        except (ValueError, RuntimeError):
                            return ""

                    async def suggest(pcm, pause_at=None):
                        # Never await a prefix on the live path. A draft may
                        # be shown early but cannot change the final result.
                        checked = await second_pass(pcm)
                        age = (len(audio) - len(pcm)) // (BLOCK * 2)
                        if (checked and len(checked) <= 2000 and not closing and
                                age <= getattr(review, 'max_age', 5) and not socket.closed and
                                (pause_at is None or pause_at == last_sound)):
                            try:
                                await socket.send_json({"suggestion": checked})
                            except ConnectionError:
                                pass
                        return checked

                    async def finish(text):
                        nonlocal closing
                        closing = True
                        stop_previews()
                        alternative = {}
                        if review and audio:
                            # A short pause can be inside the utterance. Never
                            # commit an offline decode of an earlier prefix.
                            if attempt and attempt[0] == last_sound:
                                checked = await attempt[1]
                            else:
                                checked = await second_pass(bytes(audio))
                            if checked and len(checked) <= 2000 and checked != text:
                                alternative["alternative"] = checked
                                if rank_words and not continuous:
                                    try:
                                        if await asyncio.to_thread(rank_words, text, checked):
                                            alternative["wordChoice"] = True
                                    except Exception:
                                        # No preference if optional scoring fails.
                                        pass
                        if refine and audio:
                            # Let the same in-browser planner accept the stream now
                            # or ask for another pass. No reference is sent.
                            await socket.send_json({"candidate": text, **alternative})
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
                                elif answer.data == "alternative" and alternative:
                                    text = alternative["alternative"]
                                elif answer.data != "accept":
                                    await socket.close(code=1008)
                                    return
                                break
                            alternative = {}
                        await socket.send_json({"text": text, "final": True, **alternative})

                    def combine(tail):
                        joiner = ". " if continuous else " "
                        return joiner.join(s for s in confirmed + [tail.strip()] if s)

                    for block in range(1, MAX_BLOCKS + 1):
                        message = await socket.receive(timeout=6)
                        if message.type == WSMsgType.TEXT and message.data == "finish":
                            break
                        if message.type != WSMsgType.BINARY or len(message.data) != BLOCK * 2:
                            await socket.close(code=1008)
                            return socket
                        if refine or review or (probe and block <= 80):
                            audio.extend(message.data)
                        # The records lab can ask questions without interrogative
                        # pronouns. Decode speculative endings for up to 6.4 s.
                        # Never publish the padded state to the main recognizer.
                        projecting = (probe and 14 <= block <= 80 and
                                      ((drafts and branches < 60 and
                                        (block >= 30 or not block % 2)) or
                                       (not drafts and branches < 32 and
                                        re.search(r"어느|어떤|누가|누구", previous))))
                        if projecting and (not pending or pending.done()):
                            branches += 1
                            pending = asyncio.create_task(project(bytes(audio)))
                        if review or (not continuous and not transducer):
                            quiet = quiet + 1 if not voiced(message.data) else 0
                        if review:
                            if not quiet:
                                last_sound = len(audio)
                                blocks = last_sound // (BLOCK * 2)
                                if (early and not projecting and not continuous and
                                        (preview_due(blocks, previews) or
                                         (pause_preview and 134 < blocks < 250 and
                                          blocks % 9 == 0 and previews < 36)) and
                                        (not pending or pending.done()) and
                                        (not preview or preview.done()) and
                                        (not attempt or attempt[1].done())):
                                    previews += 1
                                    preview = asyncio.create_task(suggest(bytes(audio)))
                            elif (quiet == (2 if pause_preview else 3) and last_sound
                                  and not continuous and reviews < (6 if pause_preview else 2)
                                  and (not attempt or attempt[1].done())):
                                # The numeric pass can update an editable draft on a
                                # pause while the streaming recognizer waits for more.
                                # Returning to speech invalidates that possible ending.
                                reviews += 1
                                task = (suggest(bytes(audio), last_sound) if pause_preview
                                        else second_pass(bytes(audio)))
                                attempt = last_sound, asyncio.create_task(task)
                        final, text = await asyncio.to_thread(recognize, message.data)
                        # A recognizer boundary in the middle of a number or
                        # hesitation can drop the rest of the sentence. Show
                        # the result now, allow up to 320 ms for more speech,
                        # and keep explicit stop/continuous mode independent.
                        if not continuous and not transducer:
                            if final and quiet < 15:
                                if text.strip():
                                    confirmed.append(text.strip())
                                final, text, grace = False, "", 4
                            elif grace and not final:
                                grace = 0 if text.strip() or not quiet else grace - 1
                                if not grace and quiet and not text.strip():
                                    final = True
                            text = combine(text)
                        elif continuous:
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
                    _, text = await asyncio.to_thread(recognize, None)
                    await finish(combine(text))
            except (TimeoutError, ConnectionError):
                await socket.close(code=1011)
            finally:
                for task in (preview, pending, attempt and attempt[1]):
                    if task and not task.done():
                        task.cancel()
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
            attrs = b' data-record-preview' if drafts else b''
            content = content.replace(b'<html lang="ko">', b'<html lang="ko" data-local-voice' + attrs + b'>')
            content = content.replace(b"</head>", b'<script src="./local.js"></script></head>')
        return web.Response(body=content, content_type=TYPES[path.suffix[1:]], headers=headers)

    app = web.Application(client_max_size=4096)
    app.router.add_get("/speech", stream)
    app.router.add_get("/", static)
    app.router.add_get("/{name}", static)
    return app


async def run(model_path, port, second_pass=None, language="ko", transducer=False, review_path=None,
              early=False, tail=False, words=False, quantities=None, drafts=False, operators=False):
    if operators and not (early and review_path and transducer and language == "ko" and drafts and tail):
        raise ValueError("Operator review requires Korean Zipformer, review, early drafts and tail")
    if quantities and (not review_path or not transducer or language != "ko" or
                       words or tail or second_pass):
        raise ValueError("The numeric pass requires both Korean Zipformer models alone")
    if words and (not review_path or not transducer or language != "ko"):
        raise ValueError("Word scoring requires both Korean Zipformer models")
    if tail and (not transducer or language != "ko"):
        raise ValueError("Tail previews require the streaming Korean Zipformer")
    if transducer:
        from zipformer import load
        model = load(model_path)
    else:
        import vosk
        vosk.SetLogLevel(-1)
        model = vosk.Model(str(model_path))
    refine = None
    if second_pass:
        from refine import refiner
        refine = refiner(second_pass, language)
    review = None
    if quantities:
        sys.path.insert(0, str(HERE.parent.parent / "research" / "math"))
        from number_review import NumericReview
        review = NumericReview(review_path, quantities)
    elif review_path:
        from zipformer import reviewer
        review = reviewer(review_path, operators=operators)
    projector = None
    if tail:
        from tail import projections
        projector = projections(model_path, model)
    rank_words = None
    if words:
        from korean import scorer
        rank_words = scorer()
    runner = web.AppRunner(create_app(model, refine, transducer, review, early, projector,
                                      rank_words, drafts),
                           access_log=None, shutdown_timeout=2)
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
    parser.add_argument("--zipformer", action="store_true", help="use a streaming int8 Zipformer model")
    parser.add_argument("--port", type=int, default=3000)
    parser.add_argument("--refine", type=Path, help="Optional local faster-whisper model directory")
    parser.add_argument("--review", type=Path, help="Optional local offline Zipformer model directory")
    parser.add_argument("--early", action="store_true", help="Also propose bounded interim offline hypotheses")
    parser.add_argument("--tail", action="store_true", help="Preview the ending of Korean comparisons")
    parser.add_argument("--operators", action="store_true", help="Also listen for Korean record operations at pauses")
    parser.add_argument("--drafts", action="store_true", help="Preview Korean records with --tail without a question-word gate")
    parser.add_argument("--quantities", type=Path, help="Local numeric CTC head for Korean arithmetic")
    parser.add_argument("--words", action="store_true", help="Score complete Korean alternatives with Kiwi")
    parser.add_argument("--language", choices=("ko", "en"), default="ko")
    args = parser.parse_args()
    if not args.model.is_dir():
        parser.error("Pass an extracted speech model directory")
    try:
        asyncio.run(run(args.model, args.port, args.refine, args.language,
                        args.zipformer, args.review, args.early, args.tail, args.words, args.quantities,
                        args.drafts, args.operators))
    except KeyboardInterrupt:
        pass
