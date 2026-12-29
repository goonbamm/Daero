"""Real loopback WS checks with Zipformer and all three modes. No microphone."""

import argparse
import asyncio
import json
import wave
from pathlib import Path

from aiohttp import ClientSession, WSCloseCode, WSMsgType, WSServerHandshakeError
from aiohttp.test_utils import TestServer
from serve import BLOCK, HOST, MAX_BLOCKS, create_app, files

SILENCE = bytes(BLOCK * 2)
DIRECT = "/stream?mode=direct"


async def refused(client, status, path=DIRECT, **options):
    try:
        async with client.ws_connect(path, **options):
            raise AssertionError("unexpected handshake")
    except WSServerHandshakeError as exc:
        assert exc.status == status, (exc.status, status)


async def exchange(client, origin, mode, blocks):
    async with client.ws_connect("/stream?mode=" + mode, origin=origin) as ws:
        assert await ws.receive_json() == {"ready": True}
        for pcm in blocks:
            await ws.send_bytes(pcm)
        await ws.send_str("stop")
        packets = [json.loads(msg.data) async for msg in ws]
        assert ws.close_code == WSCloseCode.OK
        assert len(packets) >= 2 and packets[-1]["final"]
        assert all(not p["final"] for p in packets[:-1])
        assert packets[-1]["audioMs"] == 80 * len(blocks)
        if mode in ("direct", "staged"):
            assert all(p["transcript"] is None for p in packets)
        else:
            assert all(isinstance(p["transcript"], str) for p in packets)
        if mode == "staged":
            assert all(not p["partial"] for p in packets if p["source"] or p["final"])
            if not any(any(block) for block in blocks):
                assert all(not p["source"] and not p["partial"] for p in packets)
        return packets[-1]


async def check(client, origin, example):
    for path in files(example):
        async with client.head(path) as response:
            assert response.status == 200, path
            assert response.headers.get("Cache-Control") == "no-store"
    missing = [
        "/public/app.js",
        "/public/package.json",
        "/model/direct.npz",
        "/incremental/model/weights.npz",
        "/incremental/model/config.json",
        "/incremental/data/dev.jsonl",
        "/serve.py",
    ]
    if example is None:
        missing.append("/example.wav")
    for path in missing:
        async with client.get(path) as response:
            assert response.status == 404
    for headers in ({"Host": "other.invalid"}, {"Origin": "https://other.invalid"}):
        async with client.get("/", headers=headers) as response:
            assert response.status == 403
    await refused(client, 403)
    await refused(client, 403, origin="null")
    await refused(client, 403, origin=origin, headers={"Host": "other.invalid"})
    await refused(client, 400, "/stream?mode=unknown", origin=origin)
    await refused(client, 400, DIRECT + "&mode=text", origin=origin)
    await refused(client, 400, "/stream?mode=joint", origin=origin)
    await refused(client, 400, "/stream?mode=lexical", origin=origin)

    async with client.ws_connect(DIRECT, origin=origin) as ws:
        assert await ws.receive_json() == {"ready": True}
        await refused(client, 409, origin=origin)
        await ws.send_bytes(SILENCE)
        await ws.close()  # cancelled without stop
    async with client.ws_connect(DIRECT, origin=origin) as ws:
        assert await ws.receive_json() == {"ready": True}
        await ws.send_bytes(SILENCE[:-2])
        assert (await ws.receive_json())["error"]
        assert (await ws.receive()).data == WSCloseCode.POLICY_VIOLATION
    async with client.ws_connect(DIRECT, origin=origin) as ws:
        assert await ws.receive_json() == {"ready": True}
        msg = await ws.receive(timeout=3)  # no PCM
        assert msg.type == WSMsgType.CLOSE and msg.data == WSCloseCode.POLICY_VIOLATION
    async with client.ws_connect(DIRECT, origin=origin) as ws:
        assert await ws.receive_json() == {"ready": True}
        assert MAX_BLOCKS == 187
        for _ in range(MAX_BLOCKS + 1):
            await ws.send_bytes(SILENCE)
        packets = [json.loads(msg.data) async for msg in ws]
        assert packets[-1]["error"] and all(not p.get("final") for p in packets)
        assert ws.close_code == WSCloseCode.POLICY_VIOLATION

    for mode in ("direct", "staged", "text"):
        if example is not None:
            with wave.open(str(example), "rb") as audio:
                blocks = []
                while data := audio.readframes(BLOCK):
                    blocks.append(data.ljust(2 * BLOCK, b"\0"))
            result = await exchange(client, origin, mode, blocks)
            if mode in ("direct", "staged"):
                assert result["source"]
                if mode == "staged":
                    assert result["prediction"] == ["점수", True, "sum", "none", 0]
            else:
                assert result["transcript"]
        quiet = await exchange(client, origin, mode, [SILENCE] * 8)
        assert quiet["source"] is None and not quiet["transcript"]
        if mode == "staged":
            click = b"\0\x80" + SILENCE[2:]
            short = await exchange(client, origin, mode, [click] * 2 + [SILENCE] * 7)
            assert short["source"] is None and not short["partial"]


async def main(args):
    app = create_app(args.model_dir, args.example, idle=1)
    async with TestServer(app, host=HOST, access_log=None) as server:
        origin = str(server.make_url("/").origin())
        async with ClientSession(base_url=origin) as client:
            await asyncio.wait_for(check(client, origin, args.example), timeout=45)
    print(
        "Loopback OK: assets, origin, busy, cancel, invalid PCM, idle, 15s limit, staged + direct + text."
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model_dir", type=Path)
    parser.add_argument(
        "--example", type=Path, help="Optional synthesized demo.jsonl WAV"
    )
    asyncio.run(main(parser.parse_args()))
