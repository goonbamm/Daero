"""Independent controls for the post hoc arithmetic check."""

import unittest

from check import display, observations
from rational import formula


def expression(code, order="ab"):
    return formula(code, order)[0]


class IdentityTests(unittest.TestCase):
    def test_exact(self):
        self.assertTrue(expression("(a-b)*100/a").agrees(expression("(1-b/a)*100")))
        self.assertTrue(expression("a/3.6").agrees(expression("a*10/36")))
        self.assertTrue(expression("0.1*a + 0.2*a").agrees(expression("a*3/10")))
        self.assertFalse(expression("a*0.333333").agrees(expression("a/3")))
        self.assertFalse(
            expression("(a-b)*c", "abc").agrees(expression("a-b*c", "abc"))
        )

    def test_false_fit_on_finite_probes(self):
        good = expression("a+b")
        wrong = expression("a+b+(a-1)*(a-9)*(a-12)*(a-18)")
        for a in (1, 9, 12, 18):
            self.assertEqual(good.evaluate((a, 7)), wrong.evaluate((a, 7)))
        self.assertFalse(good.agrees(wrong))

    def test_domain(self):
        x = expression("a/(a/b)")
        self.assertTrue(x.agrees(expression("b")))
        self.assertEqual(x.evaluate((2, 6)), 6)
        for vals in ((0, 3), (2, 0)):
            with self.assertRaises(ZeroDivisionError):
                x.evaluate(vals)
        with self.assertRaises(ValueError):
            expression("a/(b-b)")

    def test_field_order(self):
        q = 'root = Stack([Field("B (단위)", $b), Field("A (단위)", $a), Result("차이?",$a - $b)])'
        x, _ = display({"arm": "openui", "source": q}, 2)
        self.assertTrue(x.agrees(expression("b-a")))
        self.assertFalse(x.agrees(expression("a-b")))
        q = "app 계산\nnum 가로 = 1\nnum 가로폭 = 1\nshow 계산 = 가로폭 / 가로"
        x, _ = display({"arm": "genlet", "source": q}, 2)
        self.assertTrue(x.agrees(expression("b/a")))

    def test_changed_initial_values(self):
        # The first edit only changes its target field. This affects the
        # observed number, even with a correct equation, for three replies.
        row = {"initial": [4, 5], "initialResult": 9, "first": [14, 14]}
        g = {
            "expected": [],
            "initial": 2,
            "firstEdit": {"index": 0, "value": 9, "expected": 10},
        }
        it = observations("six", g, row)
        self.assertEqual(next(it), ([4, 5], 9, None))
        self.assertEqual(next(it), ([9, 5], 14, None))
        self.assertEqual(next(it), ([9, 5], 14, None))

    def test_reject_non_arithmetic(self):
        for text in [
            "max(a,b)",
            "a**2",
            "a//b",
            "a.b",
            "a+z",
            "a%2",
            "sum([a,b])",
            "a|b",
        ]:
            with self.assertRaises((ValueError, SyntaxError)):
                expression(text)
        with self.assertRaises(ValueError):
            expression("a+a", "aa")


if __name__ == "__main__":
    unittest.main()
