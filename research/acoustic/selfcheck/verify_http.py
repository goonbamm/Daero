"""Exercise the local-only opt-in surface. This test uses silence, not a device."""

import argparse
import asyncio
import sys
from pathlib import Path

from aiohttp import ClientSession
from aiohttp.test_utils import TestServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from check_server import SILENCE, refused
from serve import HOST, create_app

PATH = "/stream?mode=paired"


async def verify(model_dir, enabled):
    app = create_app(model_dir, checkup=enabled)
    async with TestServer(app, host=HOST, access_log=None) as server:
        origin = str(server.make_url("/").origin())
        async with ClientSession(base_url=origin) as client:
            for path in ("/check", "/grade.mjs", "/check.js", "/check.css"):
                async with client.get(path) as response:
                    assert response.status == (200 if enabled else 404), path
                    if enabled:
                        assert response.headers["Cache-Control"] == "no-store"
                        assert (
                            "frame-ancestors 'none'"
                            in response.headers["Content-Security-Policy"]
                        )
                        assert (
                            response.headers["Cross-Origin-Resource-Policy"]
                            == "same-origin"
                        )
            for private in (
                "/selfcheck/paired.py",
                "/data/holdout.jsonl",
                "/selfcheck/verification.json",
            ):
                async with client.get(private) as response:
                    assert response.status == 404
            if not enabled:
                await refused(client, 400, PATH, origin=origin)
                return
            await refused(client, 403, PATH)
            await refused(client, 403, PATH, origin="null")
            await refused(client, 400, PATH + "&extra=1", origin=origin)
            async with client.ws_connect(PATH, origin=origin) as ws:
                assert await ws.receive_json() == {"ready": True}
                await refused(client, 409, PATH, origin=origin)
                await ws.send_bytes(SILENCE)
                await ws.close()
            async with client.ws_connect(PATH, origin=origin) as ws:
                assert await ws.receive_json() == {"ready": True}
                for _ in range(6):
                    await ws.send_bytes(SILENCE)
                draft = await ws.receive_json()
                assert draft["transcript"] is None and "comparison" not in draft
                await ws.send_str("stop")
                last = await ws.receive_json()
                assert (
                    last["final"]
                    and last["transcript"] is None
                    and last["source"] is None
                )
                assert last["comparison"] == {
                    "previous": None,
                    "text": None,
                    "other": False,
                }


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("model_dir", type=Path)
    a = p.parse_args()
    for enabled in (False, True):
        asyncio.run(verify(a.model_dir, enabled))
    print("Opt-in routes, local origin, cancel, restart and silent finish passed.")
