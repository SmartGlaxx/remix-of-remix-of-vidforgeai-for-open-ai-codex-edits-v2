"""Test both production upload implementations without SDKs or paid jobs."""
import ast
import base64
import contextlib
import io
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
import uuid
from unittest.mock import Mock


ROOT = Path(__file__).resolve().parents[1]


def load_uploads(worker, clients, sleeps):
    tree = ast.parse((ROOT / worker / "handler.py").read_text())
    selected = ast.Module(body=[node for node in tree.body
        if isinstance(node, ast.FunctionDef) and node.name in {
            "_upload_with_retry", "upload_file_to_filebase", "upload_base64_to_filebase",
        }], type_ignores=[])
    namespace = {"os": os, "tempfile": tempfile, "uuid": uuid, "base64": base64,
        "time": SimpleNamespace(sleep=sleeps.append), "S3_BUCKET": "test-bucket",
        "get_s3_client": Mock(side_effect=clients)}
    exec(compile(selected, str(ROOT / worker / "handler.py"), "exec"), namespace)
    return namespace


class UploadRetryTests(unittest.TestCase):
    def exercise(self, worker, failures, metadata, head_failure=False):
        error = RuntimeError("AccountProblem")
        clients = []
        for index in range(4):
            client = Mock()
            client.head_object.return_value = {"Metadata": metadata}
            if index < failures:
                if head_failure:
                    client.head_object.side_effect = error
                else:
                    client.upload_file.side_effect = error
            clients.append(client)
        sleeps = []
        namespace = load_uploads(worker, clients, sleeps)
        with tempfile.TemporaryDirectory() as directory:
            local = Path(directory) / "final.mp4"
            local.write_bytes(b"saved-render")
            log = io.StringIO()
            with contextlib.redirect_stdout(log):
                if failures == 4:
                    with self.assertRaises(RuntimeError) as raised:
                        namespace["upload_file_to_filebase"](str(local), "capscify/videos")
                    self.assertIs(raised.exception, error)
                    result = None
                else:
                    result = namespace["upload_file_to_filebase"](str(local), "capscify/videos")
            self.assertEqual(local.read_bytes(), b"saved-render")
        attempts = min(failures + 1, 4)
        self.assertEqual(namespace["get_s3_client"].call_count, attempts)
        self.assertEqual(sleeps, [2, 5, 12][:attempts - 1])
        self.assertEqual(log.getvalue().count("upload attempt "), failures)
        calls = [client.upload_file.call_args.args for client in clients[:attempts]]
        self.assertTrue(all(call == calls[0] for call in calls))
        self.assertEqual(calls[0][1], "test-bucket")
        self.assertTrue(calls[0][2].startswith("capscify/videos/"))
        if result is not None:
            expected = ("https://ipfs.filebase.io/ipfs/saved-cid" if metadata else
                        "https://test-bucket.s3.filebase.com/" + calls[0][2])
            self.assertEqual(result, expected)

    def test_transient_upload_failure_recovers_on_third_attempt(self):
        for worker in ("api-gateway", "ltx2"):
            with self.subTest(worker=worker):
                self.exercise(worker, 2, {"Cid": "saved-cid"})

    def test_four_attempt_ceiling_preserves_original_error_and_same_key(self):
        for worker in ("api-gateway", "ltx2"):
            with self.subTest(worker=worker):
                self.exercise(worker, 4, {})

    def test_metadata_failure_retries_with_lowercase_cid(self):
        for worker in ("api-gateway", "ltx2"):
            with self.subTest(worker=worker):
                self.exercise(worker, 1, {"cid": "saved-cid"}, head_failure=True)

    def test_success_without_cid_uses_s3_url_without_delay(self):
        for worker in ("api-gateway", "ltx2"):
            with self.subTest(worker=worker):
                self.exercise(worker, 0, {})

    def test_base64_temp_file_is_cleaned_after_success_or_exhaustion(self):
        for fail in (False, True):
            with self.subTest(fail=fail):
                clients = [Mock() for _ in range(4)]
                for client in clients:
                    client.head_object.return_value = {"Metadata": {}}
                    if fail:
                        client.upload_file.side_effect = RuntimeError("AccountProblem")
                namespace = load_uploads("api-gateway", clients, [])
                with contextlib.redirect_stdout(io.StringIO()):
                    if fail:
                        with self.assertRaises(RuntimeError):
                            namespace["upload_base64_to_filebase"]("c2F2ZWQ=", "frames", "png")
                    else:
                        namespace["upload_base64_to_filebase"]("c2F2ZWQ=", "frames", "png")
                self.assertFalse(os.path.exists(clients[0].upload_file.call_args.args[0]))


if __name__ == "__main__":
    unittest.main()