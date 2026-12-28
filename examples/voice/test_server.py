"""Loopback transport checks using a synthetic recognizer. No model is needed."""
from unittest import main, TestCase
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch, MagicMock

from aiohttp import WSServerHandshakeError, WSMsgType
from aiohttp.test_utils import AioHTTPTestCase

from server import BLOCK, create_app, preview_due
from zipformer import Endpoint, Stream, files, reviewer


class OperatorReviewTest(TestCase):
    @patch.dict("sys.modules", {"sherpa_onnx": MagicMock()})
    @patch("zipformer.files", side_effect=lambda directory: dict(num_threads=1))
    def test_operator_vocabulary_is_opt_in(self, _files):
        import sherpa_onnx
        create = sherpa_onnx.OfflineRecognizer.from_transducer
        standard = reviewer(Path("."))
        create.assert_called_once_with(num_threads=1)
        self.assertFalse(hasattr(standard, "on_pause"))
        draft = reviewer(Path("."), operators=True)
        self.assertTrue(draft.on_pause)
        self.assertEqual(draft.max_age, 8)
        options = create.call_args.kwargs
        self.assertEqual(options["decoding_method"], "modified_beam_search")
        self.assertEqual((options["max_active_paths"], options["hotwords_score"]), (6, 2.0))
        words = Path(options["hotwords_file"]).read_text(encoding="utf-8").splitlines()
        self.assertIn("합계", words)
        self.assertEqual(len(set(words)), len(words))
        for word in words:
            self.assertRegex(word, r"^[가-힣]+$")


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
        self.assertNotIn("data-record-preview", await page.text())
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
    async def test_pause_can_be_revised_or_completed(self):
        loud = b"\x80\x05" * BLOCK
        quiet = bytes(BLOCK * 2)
        async with self.stream() as socket:
            await socket.receive_json()
            for frame in [loud, quiet, quiet, loud]:
                await socket.send_bytes(frame)
            await socket.receive_json()
            self.assertEqual(await socket.receive_json(), {"final": False, "text": "timer for five minutes"})
            self.assertEqual(await socket.receive_json(), {"final": False, "text": "timer for five minutes timer"})
            await socket.send_str("finish")
            self.assertEqual(await socket.receive_json(), {"final": True, "text": "timer for five minutes stopped"})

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


class TransducerTest(AioHTTPTestCase):
    async def get_application(self):
        return create_app(object(), transducer=True)

    @patch("zipformer.Stream")
    async def test_zipformer_uses_whole_replacement_hypotheses(self, stream):
        stream.return_value.decode.side_effect = [(False, "십"), (False, "십오만"), (True, "십오만 원")]
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            self.assertEqual(await socket.receive_json(), {"ready": True})
            for phrase in ("십", "십오만", "십오만 원"):
                await socket.send_bytes(bytes(BLOCK * 2))
                self.assertEqual(await socket.receive_json(), {"final": phrase.endswith("원"), "text": phrase})
        stream.assert_called_once()


class ReviewTest(AioHTTPTestCase):
    async def get_application(self):
        def recognize(samples):
            return str(len(samples)//(BLOCK * 2)) + " blocks"
        return create_app(object(), transducer=True, review=recognize)

    @patch("zipformer.Stream")
    async def test_a_review_of_a_pause_is_invalidated_by_more_speech(self, stream):
        stream.return_value.decode.side_effect = [(False, "one")] * 5 + [(True, "one two")]
        origin = str(self.server.make_url("/")).rstrip("/")
        loud = b"\x80\x05" * BLOCK
        quiet = bytes(BLOCK * 2)
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            await socket.receive_json()
            for frame in [loud, quiet, quiet, quiet, loud, loud]:
                await socket.send_bytes(frame)
            self.assertEqual(await socket.receive_json(), {"final": False, "text": "one"})
            self.assertEqual(await socket.receive_json(),
                             {"final": True, "text": "one two", "alternative": "6 blocks"})

    @patch("zipformer.Stream")
    async def test_short_pause_overlaps_the_endpoint(self, stream):
        stream.return_value.decode.side_effect = [(False, "one")] * 5 + [(True, "one")]
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            await socket.receive_json()
            await socket.send_bytes(b"\x00\x12" * BLOCK)
            for _ in range(5):
                await socket.send_bytes(bytes(BLOCK*2))
            self.assertFalse((await socket.receive_json())["final"])
            self.assertEqual((await socket.receive_json())["alternative"], "4 blocks")


class RecordPreviewTest(AioHTTPTestCase):
    async def get_application(self):
        return create_app(object(), transducer=True, tail=lambda: None, drafts=True)

    async def test_exposes_only_the_opt_in_switch(self):
        page = await self.client.get("/")
        self.assertIn("data-local-voice data-record-preview", await page.text())
        self.assertEqual((await self.client.get("/operators.txt")).status, 404)


class PausePreviewTest(AioHTTPTestCase):
    async def get_application(self):
        def recognize(pcm):
            return str(len(pcm)//(BLOCK * 2)) + " blocks"
        recognize.on_pause = True
        recognize.max_age = 12
        return create_app(object(), transducer=True, early=True, review=recognize)

    @patch("zipformer.Stream")
    async def test_pause_can_preview_but_resumed_speech_wins(self, stream):
        stream.return_value.decode.side_effect = [(False, "")] * 3 + [(True, "more")]
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            await socket.receive_json()
            loud = b"\x80\x05" * BLOCK
            for frame in (loud, bytes(BLOCK * 2), bytes(BLOCK * 2)):
                await socket.send_bytes(frame)
            self.assertEqual(await socket.receive_json(), {"suggestion": "3 blocks"})
            await socket.send_bytes(loud)
            self.assertEqual(await socket.receive_json(), {"final": True, "text": "more",
                                                           "alternative": "4 blocks"})

    @patch("zipformer.Stream")
    async def test_pause_reuses_only_the_last_voiced_block(self, stream):
        stream.return_value.decode.side_effect = [(False, "")] * 3 + [(True, "first")]
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            await socket.receive_json()
            for frame in (b"\x80\x05" * BLOCK, bytes(BLOCK * 2), bytes(BLOCK * 2)):
                await socket.send_bytes(frame)
            self.assertEqual(await socket.receive_json(), {"suggestion": "3 blocks"})
            await socket.send_bytes(bytes(BLOCK * 2))
            self.assertEqual(await socket.receive_json(), {"final": True, "text": "first",
                                                           "alternative": "3 blocks"})


class EarlyTest(AioHTTPTestCase):
    async def get_application(self):
        return create_app(object(), transducer=True, early=True,
                          review=lambda pcm: str(len(pcm)//(BLOCK * 2)) + " blocks")

    @patch("zipformer.Stream")
    async def test_early_prefix_is_optional_and_does_not_replace_the_final_audio(self, stream):
        stream.return_value.decode.side_effect = [(False, "")] * 14 + [(True, "spoken")]
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            await socket.receive_json()
            loud = b"\x80\x05" * BLOCK
            for _ in range(14):
                await socket.send_bytes(loud)
            self.assertEqual(await socket.receive_json(), {"suggestion": "14 blocks"})
            await socket.send_bytes(loud)
            self.assertEqual(await socket.receive_json(), {"final": True, "text": "spoken",
                                                           "alternative": "15 blocks"})

    @patch("zipformer.Stream")
    async def test_continuous_audio_does_not_speculate(self, stream):
        stream.return_value.decode.side_effect = [(False, "")] * 20 + [(True, "all")]
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech?continuous=1", origin=origin) as socket:
            await socket.receive_json()
            for _ in range(20):
                await socket.send_bytes(b"\x80\x05" * BLOCK)
            await socket.send_str("finish")
            self.assertEqual(await socket.receive_json(), {"final": True, "text": "all",
                                                           "alternative": "20 blocks"})


class ModelFilesTest(TestCase):
    def test_recent_speech_can_revoke_a_delayed_endpoint(self):
        gate = Endpoint()
        for _ in range(10):
            self.assertFalse(gate.confirm(False, False))
        self.assertFalse(gate.confirm(True, True))
        self.assertFalse(gate.confirm(True, True))
        self.assertFalse(gate.confirm(False, True))
        for _ in range(3):
            self.assertFalse(gate.confirm(False, False))
        self.assertTrue(gate.confirm(True, False))

    def test_ambient_noise_grace_is_bounded(self):
        gate = Endpoint()
        for _ in range(8):
            self.assertFalse(gate.confirm(True, True))
        self.assertTrue(gate.confirm(True, True))

    def test_stream_waits_through_short_pause_and_releases_at_a_true_end(self):
        class Model:
            def create_stream(self):
                return None
        gate = Stream(Model()).endpoint
        for _ in range(4):
            self.assertFalse(gate.confirm(True, False))
        for _ in range(8):
            self.assertFalse(gate.confirm(True, True))
        self.assertFalse(gate.confirm(False, True))
        for _ in range(9):
            self.assertFalse(gate.confirm(False, False))
        self.assertFalse(gate.confirm(True, False))
        # A delayed endpoint can arrive just as the next clause begins.
        self.assertFalse(gate.confirm(True, True))
        self.assertFalse(gate.confirm(False, True))
        for _ in range(10):
            self.assertFalse(gate.confirm(False, False))
        self.assertTrue(gate.confirm(True, False))
        # The gate resets, and cannot keep the microphone on indefinitely.
        for _ in range(15):
            self.assertFalse(gate.confirm(True, True))
        self.assertTrue(gate.confirm(True, True))

    def test_stalled_transducer_defers_to_varying_acoustic_energy(self):
        gate = Endpoint(min_silence=10, cap=16, active_cap=96)
        for _ in range(6):
            for peak in (.017, .15, .12, .04, .22, .02, .008, .26):
                self.assertFalse(gate.confirm(True, peak > .01, peak))
        for _ in range(11):
            self.assertFalse(gate.confirm(True, False, 0))
        self.assertTrue(gate.confirm(True, False, 0))
        # A steady background and isolated transient use the ordinary cap.
        for levels in ([.25] * 16, [.02] * 15 + [.4]):
            for i, v in enumerate(levels):
                self.assertEqual(gate.confirm(True, True, v), i == 15)
        # Even a varying background cannot hold this gate indefinitely.
        for i, v in enumerate([.09, .012] * 48):
            self.assertEqual(gate.confirm(True, True, v), i == 95)

    def test_preview_budget_includes_long_clauses(self):
        slots = []
        for i in range(1, 251):
            if preview_due(i, len(slots)):
                slots.append(i)
        self.assertEqual(slots[:12], list(range(14, 59, 4)))
        self.assertEqual(len(slots), 22)
        self.assertGreaterEqual(slots[-1], 112)
        self.assertTrue(preview_due(134, 4))
        self.assertFalse(preview_due(140, 4))

    def test_early_mode_requires_two_models(self):
        with self.assertRaises(ValueError):
            create_app(object(), early=True)

    def test_zipformer_artifacts_are_unambiguous(self):
        with TemporaryDirectory() as path:
            folder = Path(path)
            with self.assertRaises(ValueError):
                files(folder)
            for name in ("tokens.txt", "encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx"):
                (folder / name).touch()
            self.assertEqual(files(folder)["num_threads"], 1)
            (folder / "encoder-extra.int8.onnx").touch()
            with self.assertRaises(ValueError):
                files(folder)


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
