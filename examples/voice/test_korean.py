"""Exercise bounded word scoring with no external models."""
from unittest import TestCase, main
from unittest.mock import patch, Mock

from aiohttp.test_utils import AioHTTPTestCase

from korean import prefer
from server import create_app, BLOCK

FIRST = "어느 역의 평균 대기 시간이 제일 짧아?"
SECOND = "어느 역의 평균 배차 시간이 제일 짧아?"


class ScoreTest(TestCase):
    def test_normalized_score_and_ties(self):
        def check(a, b):
            scores = iter([a, b])
            return prefer(FIRST, SECOND, lambda _, top_n: [(None, next(scores))])

        self.assertTrue(check(-82, -61))
        self.assertFalse(check(-65, -64))
        self.assertFalse(check(-65, -76))
        self.assertFalse(check(-82, float('nan')))

    def test_filter_before_executing_language_model(self):
        rank = Mock()
        for q in ["아이들 심부름", "어느 역이 제일 짧아 2", "어느 역이 제일 짧지 않나",
                  "A", FIRST * 20, FIRST + "<"]:
            self.assertFalse(prefer(FIRST, q, rank))
        rank.assert_not_called()

    def test_review_is_required(self):
        with self.assertRaises(ValueError):
            create_app(object(), rank_words=prefer)


class HintTest(AioHTTPTestCase):
    async def get_application(self):
        self.scorer = Mock(return_value=True)
        return create_app(object(), transducer=True, review=lambda _: SECOND, rank_words=self.scorer)

    @patch("zipformer.Stream")
    async def test_score_is_only_a_hint_between_whole_transcripts(self, stream):
        stream.return_value.decode.return_value = True, FIRST
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            self.assertTrue((await socket.receive_json())["ready"])
            await socket.send_bytes(bytes(BLOCK * 2))
            self.assertEqual(await socket.receive_json(),
                             {"text": FIRST, "alternative": SECOND, "wordChoice": True, "final": True})
        self.scorer.assert_called_once_with(FIRST, SECOND)

    @patch("zipformer.Stream")
    async def test_scorer_failure_does_not_stop_recognition(self, stream):
        self.scorer.side_effect = RuntimeError()
        stream.return_value.decode.return_value = True, FIRST
        origin = str(self.server.make_url("/")).rstrip("/")
        async with self.client.ws_connect("/speech", origin=origin) as socket:
            self.assertTrue((await socket.receive_json())["ready"])
            await socket.send_bytes(bytes(BLOCK * 2))
            self.assertEqual(await socket.receive_json(),
                             {"text": FIRST, "alternative": SECOND, "final": True})
        self.scorer.assert_called_once_with(FIRST, SECOND)


if __name__ == "__main__":
    main()
