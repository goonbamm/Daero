"""Checks for the optional speech head. Requires no waveform or upstream model."""
from pathlib import Path
from unittest import TestCase, main

import numpy as np

from ear import Head, greedy, native, numeral, render, sino
from number_review import active_pcm, reading


class NumericTest(TestCase):
    def test_both_readings(self):
        for n in range(1, 100):
            self.assertEqual(numeral(native(n)), n)
        for n in range(1, 100000):
            self.assertEqual(numeral(sino(n)), n)
        for word in ('', '오오', '십백', '한이', '일십', '십십', '세열', '영', '만만'):
            self.assertIsNone(numeral(word))

    def test_only_the_spoken_number_tags_count(self):
        tags = ['이', '름', '이', '#이', '인', '사', '람', '#열', '#두', '명', '·', '·']
        self.assertEqual(render(tags)[0], [2, 12])
        self.assertEqual(reading(tags), '이름이2인사람12명…')
        self.assertEqual(reading(tags[:4]), '')
        self.assertEqual(reading(['#십', '#십'] + tags), '')
        self.assertEqual(reading(['#두', '명'] * 7), '')

    def test_ctc_repeated_letters(self):
        self.assertEqual(greedy(np.eye(3)[[1, 1, 0, 1, 2, 2, 0]], ['', '가', '나']),
                         ['가', '가', '나'])

    def test_pcm_bounds(self):
        self.assertEqual(active_pcm(bytes(32000 * 2)), b'')
        self.assertEqual(active_pcm(b'\xff\x7f' * 400), b'')
        self.assertEqual(active_pcm(b'\xff\x7f' * 320001), b'')
        audio = bytes(16000) + b'\x00\x80' * 800
        self.assertEqual(active_pcm(audio + bytes(4000)), audio)

    def test_arrays_only(self):
        model = Head(Path(__file__).with_name('ear.npz'))
        x = np.zeros((29, 512), dtype='f')
        y = model(x)
        self.assertEqual(y.shape, (29, 396))
        self.assertTrue(np.isfinite(y).all())
        np.testing.assert_array_equal(model(x), y)


if __name__ == '__main__':
    main()
