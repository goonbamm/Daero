"""No model files or network. Run with requirements-tail.txt installed."""
from unittest import main, TestCase
from unittest.mock import patch

from aiohttp.test_utils import AioHTTPTestCase
import numpy as np

from server import BLOCK, create_app
from tail import Projection


class StateTest(TestCase):
    def test_only_whole_windows_update_state(self):
        chunks = []

        def extract(data, start, count):
            chunks.append((len(data), start, count))
            return np.ones((count, 80), dtype=np.float32)

        def decode(window, state):
            self.assertEqual(window.shape, (39, 80))
            _, ids, _ = state
            token = 1 if window.min() > 0 else 2
            return None, (*ids, token), None

        run = Projection(extract, decode, (None, (0, 0), None), {1: "A", 2: "B"})
        block = bytes(BLOCK * 2)
        self.assertEqual(run(block * 4), "BB")
        self.assertEqual(run(block * 6), "ABB")
        self.assertEqual(run(block * 7), "ABB")
        self.assertEqual(run(block * 10), "AABB")
        self.assertEqual(run.state[1], (0, 0, 1, 1))
        self.assertEqual(chunks[1], (len(block) * 2, 0, 46))
        self.assertEqual(chunks[2], (len(block), 32, 22))
        for invalid in [block * 10, block * 9, block * 81, block * 11 + b"x"]:
            with self.assertRaises(ValueError):
                run(invalid)

    def test_requires_streaming_model(self):
        with self.assertRaises(ValueError):
            create_app(object(), tail=lambda: None)
        with self.assertRaises(ValueError):
            create_app(object(), transducer=True, drafts=True)


class TailTest(AioHTTPTestCase):
    async def get_application(self):
        self.fail_probe = False
        self.calls = []

        def peek(pcm):
            self.calls.append(len(pcm) // (BLOCK * 2))
            if self.fail_probe:
                raise RuntimeError("Secondary inference stopped")
            return "어느 구역의 평균 온도가 가장 낮"

        return create_app(object(), transducer=True, tail=lambda: peek)

    def open_stream(self, extra=""):
        origin = str(self.server.make_url("/")).rstrip("/")
        return self.client.ws_connect("/speech" + extra, origin=origin)

    @patch("zipformer.Stream")
    async def test_direction_is_tentative(self, stream):
        text = "어느 구역의 평균 온도가"
        stream.return_value.decode.side_effect = [(False, text)] * 14 + [(True, text + " 가장 높아?")]
        async with self.open_stream() as socket:
            self.assertTrue((await socket.receive_json())["ready"])
            for _ in range(14):
                await socket.send_bytes(bytes(BLOCK * 2))
            self.assertEqual(await socket.receive_json(), {"text": text, "final": False})
            self.assertEqual(await socket.receive_json(), {"tail": text + " 가장 낮"})
            await socket.send_str("finish")
            self.assertEqual(await socket.receive_json(), {"text": text + " 가장 높아?", "final": True})
        self.assertEqual(self.calls, [14])

    @patch("zipformer.Stream")
    async def test_preview_error_keeps_the_primary_stream(self, stream):
        self.fail_probe = True
        text = "어떤 가게"
        stream.return_value.decode.side_effect = [(False, text)] * 20 + [(True, text + " 결과")]
        async with self.open_stream() as socket:
            self.assertTrue((await socket.receive_json())["ready"])
            for _ in range(20):
                await socket.send_bytes(bytes(BLOCK * 2))
            self.assertEqual(await socket.receive_json(), {"text": text, "final": False})
            await socket.send_str("finish")
            self.assertEqual(await socket.receive_json(), {"final": True, "text": text + " 결과"})
        self.assertEqual(self.calls, [14])

    @patch("zipformer.Stream")
    async def test_ordinary_and_continuous_speech_do_not_fork(self, stream):
        for query, text in [("", "간식 비용이 궁금해"), ("?continuous=1", "어느 구역")]:
            stream.return_value.decode.side_effect = [(False, text)] * 20 + [(True, text)]
            async with self.open_stream(query) as socket:
                self.assertTrue((await socket.receive_json())["ready"])
                for _ in range(20):
                    await socket.send_bytes(bytes(BLOCK * 2))
                self.assertEqual(await socket.receive_json(), {"text": text, "final": False})
                await socket.send_str("finish")
                self.assertEqual(await socket.receive_json(), {"text": text, "final": True})
        self.assertEqual(self.calls, [])


class DraftTest(AioHTTPTestCase):
    async def get_application(self):
        self.calls = []

        def estimate(pcm):
            self.calls.append(len(pcm) // (BLOCK * 2))
            return "조건에 맞는 항목의 총합"

        return create_app(object(), transducer=True, tail=lambda: estimate, drafts=True)

    @patch("zipformer.Stream")
    async def test_declarative_sentence_keeps_the_real_final(self, stream):
        origin = str(self.server.make_url("/")).rstrip("/")
        wording = "조건에 맞는 항목의"
        stream.return_value.decode.side_effect = [(False, wording)] * 14 + [(True, wording + " 평균")]
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            self.assertTrue((await socket.receive_json())["ready"])
            for _ in range(14):
                await socket.send_bytes(bytes(BLOCK * 2))
            self.assertEqual((await socket.receive_json())["text"], wording)
            self.assertEqual((await socket.receive_json())["tail"], wording + " 총합")
            await socket.send_str("finish")
            self.assertEqual(await socket.receive_json(), {"text": wording + " 평균", "final": True})
        self.assertEqual(self.calls, [14])


if __name__ == "__main__":
    main()
