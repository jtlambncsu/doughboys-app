"""Tests for checks.py."""

import unittest

from checks import MIN_AUDIO_BYTES, NotAudioError, check_download


class CheckDownloadTest(unittest.TestCase):
    def test_accepts_episode_audio(self):
        check_download("audio/mpeg", 80_000_000)
        check_download("application/octet-stream", 80_000_000)
        check_download(None, 80_000_000)

    def test_refuses_web_pages(self):
        with self.assertRaises(NotAudioError):
            check_download("text/html; charset=utf-8", 80_000_000)

    def test_refuses_tiny_files(self):
        with self.assertRaises(NotAudioError):
            check_download("audio/mpeg", MIN_AUDIO_BYTES - 1)


if __name__ == "__main__":
    unittest.main()
