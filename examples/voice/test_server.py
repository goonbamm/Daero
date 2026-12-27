"""Loopback transport checks using a synthetic recognizer. No model is needed."""
from unittest import main
from unittest.mock import patch

from aiohttp import WSServerHandshakeError, WSMsgType
from aiohttp.test_utils import AioHTTPTestCase

from server import BLOCK, create_app


class Fake:
    def __init__(self, *_):
        self.n = 0

    def AcceptWaveform(self, data):
        self.n += 1
        return self.n == 3

    def PartialResult(self):
        return '{"partial":"timer"}'

    def FinalResult(self):
        return '{"text":"stopped"}'

    def Result(self):
        return '{"text":"timer for five minutes"}'


class VoiceServerTest(AioHTTPTestCase):
    async def get_application(self):
        return create_app(object())

    def stream(self, origin=None):
        return self.client.ws_connect(
            "/speech", origin=origin or str(self.server.make_url("/")).rstrip("/")
        )

    async def test_site(self):
        page = await self.client.get("/")
        self.assertIn("data-local-voice", await page.text())
        self.assertIn("frame-ancestors 'none'", page.headers["Content-Security-Policy"])
        self.assertFalse((await (await self.client.get("/config")).json())["ai"])
        self.assertEqual((await self.client.get("/server.py")).status, 404)
        self.assertEqual((await self.client.get("/", headers={"Host": "example.org"})).status, 403)
        with self.assertRaises(WSServerHandshakeError) as error:
            await self.stream("https://invalid.example")
        self.assertEqual(error.exception.status, 403)

    @patch("vosk.KaldiRecognizer", Fake)
    async def test_partials_and_endpoint(self):
        async with self.stream() as socket:
            self.assertEqual(await socket.receive_json(), {"ready": True})
            with self.assertRaises(WSServerHandshakeError) as error:
                await self.stream()
            self.assertEqual(error.exception.status, 409)
            for _ in range(3):
                await socket.send_bytes(bytes(BLOCK * 2))
            self.assertEqual(await socket.receive_json(), {"final": False, "text": "timer"})
            self.assertEqual(await socket.receive_json(),
                             {"final": True, "text": "timer for five minutes"})
            self.assertEqual((await socket.receive()).type, WSMsgType.CLOSE)

    @patch("vosk.KaldiRecognizer", Fake)
    async def test_user_stop(self):
        async with self.stream() as socket:
            await socket.receive_json()
            await socket.send_str("finish")
            self.assertEqual(await socket.receive_json(), {"final": True, "text": "stopped"})

    @patch("vosk.KaldiRecognizer", Fake)
    async def test_multiple_sentences_keep_the_first_endpoint(self):
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech?continuous=1", origin=origin) as socket:
            self.assertEqual(await socket.receive_json(), {"ready": True})
            for _ in range(4):
                await socket.send_bytes(bytes(BLOCK * 2))
            self.assertEqual(await socket.receive_json(), {"final": False, "text": "timer"})
            self.assertEqual(await socket.receive_json(),
                             {"final": False, "text": "timer for five minutes"})
            self.assertEqual(await socket.receive_json(),
                             {"final": False, "text": "timer for five minutes. timer"})
            await socket.send_str("finish")
            self.assertEqual(await socket.receive_json(),
                             {"final": True, "text": "timer for five minutes. stopped"})

    @patch("vosk.KaldiRecognizer", Fake)
    async def test_wrong_frame_size(self):
        async with self.stream() as socket:
            await socket.receive_json()
            await socket.send_bytes(bytes(50))
            self.assertEqual((await socket.receive()).data, 1008)


class SecondPassTest(AioHTTPTestCase):
    async def get_application(self):
        self.calls = []

        def retry(data):
            self.calls.append(len(data))
            return "corrected text"
        return create_app(object(), retry)

    @patch("vosk.KaldiRecognizer", Fake)
    async def test_accepted_text_never_runs_another_decoder(self):
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            await socket.receive_json()
            for _ in range(3):
                await socket.send_bytes(bytes(BLOCK * 2))
            self.assertFalse((await socket.receive_json())["final"])
            self.assertEqual(await socket.receive_json(), {"candidate": "timer for five minutes"})
            await socket.send_str("accept")
            self.assertEqual(await socket.receive_json(),
                             {"final": True, "text": "timer for five minutes"})
        self.assertEqual(self.calls, [])

    @patch("vosk.KaldiRecognizer", Fake)
    async def test_second_pass_is_bounded_to_the_current_turn(self):
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech?continuous=1", origin=origin) as socket:
            await socket.receive_json()
            await socket.send_bytes(bytes(BLOCK * 2))
            await socket.send_str("finish")
            self.assertFalse((await socket.receive_json())["final"])
            self.assertEqual(await socket.receive_json(), {"candidate": "stopped"})
            await socket.send_str("refine")
            self.assertEqual(await socket.receive_json(),
                             {"final": True, "text": "corrected text"})
        self.assertEqual(self.calls, [BLOCK * 2])


if __name__ == "__main__":
    main()
