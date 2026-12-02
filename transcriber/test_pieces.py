"""Tests for pieces.py. Run: python -m unittest (see README)."""

import unittest

from pieces import CUT_WINDOW_SECONDS, PIECE_SECONDS, SAMPLE_RATE, cut_points

S = SAMPLE_RATE
PIECE = PIECE_SECONDS * S


class CutPointsTest(unittest.TestCase):
    def test_short_audio_is_one_piece(self):
        self.assertEqual(cut_points(21 * 60 * S, []), [0, 21 * 60 * S])

    def test_long_audio_is_cut_about_every_twenty_minutes(self):
        total = 180 * 60 * S
        cuts = cut_points(total, [])
        self.assertEqual(cuts[0], 0)
        self.assertEqual(cuts[-1], total)
        for a, b in zip(cuts, cuts[1:]):
            self.assertLessEqual(b - a, PIECE + CUT_WINDOW_SECONDS * S)

    def test_cuts_in_the_pause_nearest_each_mark(self):
        # Speech everywhere except a pause centred 30 s after the 20-minute mark.
        pause = PIECE + 30 * S
        speech = [{"start": 0, "end": pause - S}, {"start": pause + S, "end": 45 * 60 * S}]
        self.assertEqual(cut_points(45 * 60 * S, speech)[1], pause)

    def test_ignores_pauses_too_far_from_the_mark(self):
        pause = PIECE + 5 * 60 * S
        speech = [{"start": 0, "end": pause - S}, {"start": pause + S, "end": 45 * 60 * S}]
        self.assertEqual(cut_points(45 * 60 * S, speech)[1], PIECE)


if __name__ == "__main__":
    unittest.main()
