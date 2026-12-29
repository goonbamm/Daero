"""Verify the launcher offline with tiny fixtures, never the network or a microphone."""

import hashlib
import io
import tempfile
import tomllib
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import try_voice as launch


class Download(io.BytesIO):
    def geturl(self):
        return "https://example.invalid/fixture"


class CheckLauncher(unittest.TestCase):
    def test_dependencies(self):
        script = Path(launch.__file__)
        requirements = script.with_name("requirements.txt").read_text().splitlines()
        body = script.read_text().split("# /// script\n", 1)[1].split("# ///", 1)[0]
        metadata = tomllib.loads("\n".join(row[2:] for row in body.splitlines()))
        self.assertEqual(metadata["dependencies"], requirements)

    def setUp(self):
        work = tempfile.TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.folder = Path(work.name) / "model"
        self.file = self.folder / "tokens.txt"
        self.enterContext(redirect_stdout(io.StringIO()))
        self.request = self.enterContext(patch.object(launch, "urlopen"))
        self.enterContext(
            patch.object(
                launch,
                "FILES",
                {self.file.name: (3, hashlib.sha256(b"abc").hexdigest())},
            )
        )

    def test_first_use_needs_opt_in(self):
        with self.assertRaisesRegex(ValueError, "--download"):
            launch.prepare(self.folder, False)
        self.request.assert_not_called()
        self.assertFalse(self.folder.exists())

    def test_cached_file_works_without_network(self):
        self.request.return_value = Download(b"abc")
        launch.prepare(self.folder, True)
        self.assertEqual(list(self.folder.iterdir()), [self.file])
        self.assertEqual(self.file.read_bytes(), b"abc")
        launch.prepare(self.folder, False)
        launch.prepare(self.folder, True)
        self.request.assert_called_once_with(launch.SOURCE + self.file.name, timeout=60)

    def test_do_not_overwrite_a_bad_existing_file(self):
        self.folder.mkdir()
        self.file.write_bytes(b"bad")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            launch.prepare(self.folder, True)
        self.request.assert_not_called()
        self.assertEqual(self.file.read_bytes(), b"bad")

    def test_partial_corrupt_oversized(self):
        for data in (b"a", b"bad", b"abcd"):
            with self.subTest(data=data):
                self.request.return_value = Download(data)
                with self.assertRaises(ValueError):
                    launch.prepare(self.folder, True)
                self.assertEqual(list(self.folder.iterdir()), [])

    def test_download_interrupted(self):
        self.request.side_effect = TimeoutError("unlogged redirect")
        with self.assertRaises(RuntimeError) as caught:
            launch.prepare(self.folder, True)
        self.assertNotIn("unlogged", str(caught.exception))
        self.assertEqual(list(self.folder.iterdir()), [])

    def test_simultaneous_writer_keeps_first_copy(self):
        def race(*args, **kwargs):
            self.file.write_bytes(b"old")
            return Download(b"abc")

        self.request.side_effect = race
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            launch.prepare(self.folder, True)
        self.assertEqual(list(self.folder.iterdir()), [self.file])
        self.assertEqual(self.file.read_bytes(), b"old")

    def test_unexpected_graph_stops_before_downloading(self):
        self.folder.mkdir()
        (self.folder / "encoder-old.int8.onnx").touch()
        with self.assertRaisesRegex(ValueError, "Unexpected encoder"):
            launch.prepare(self.folder, True)
        self.request.assert_not_called()

    def test_node_version(self):
        with (
            patch.object(launch.shutil, "which", return_value=None),
            self.assertRaisesRegex(RuntimeError, "Node.js"),
        ):
            launch.check_node()
        with patch.object(launch.shutil, "which", return_value="/node"):
            with (
                patch.object(launch.subprocess, "check_output", return_value="v20.1.0"),
                self.assertRaisesRegex(RuntimeError, "Node.js"),
            ):
                launch.check_node()
            with patch.object(
                launch.subprocess, "check_output", return_value="v22.0.0"
            ):
                launch.check_node()


if __name__ == "__main__":
    unittest.main()
