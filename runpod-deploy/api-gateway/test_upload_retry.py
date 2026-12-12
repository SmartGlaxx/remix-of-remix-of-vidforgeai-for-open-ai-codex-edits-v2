"""Test both production upload implementations without SDKs or paid jobs."""
import ast
import base64
import contextlib
import io
import os
import sys
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
import uuid
from urllib.parse import quote
from unittest.mock import Mock, patch


ROOT = Path(__file__).resolve().parents[1]


def load_uploads(worker, clients, sleeps, public_base=""):
    tree = ast.parse((ROOT / worker / "handler.py").read_text())
    selected = ast.Module(body=[node for node in tree.body
        if isinstance(node, ast.FunctionDef) and node.name in {
            "_upload_with_retry", "_public_storage_url", "upload_file_to_storage", "upload_base64_to_storage", "storage_list",
        }], type_ignores=[])
    namespace = {"os": os, "tempfile": tempfile, "uuid": uuid, "base64": base64,
        "time": SimpleNamespace(sleep=sleeps.append), "S3_BUCKET": "test-bucket",
        "BUCKET_PUBLIC_BASE_URL": public_base, "quote": quote,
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
                        namespace["upload_file_to_storage"](str(local), "capscify/videos")
                    self.assertIs(raised.exception, error)
                    result = None
                else:
                    result = namespace["upload_file_to_storage"](str(local), "capscify/videos")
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
                            namespace["upload_base64_to_storage"]("c2F2ZWQ=", "frames", "png")
                    else:
                        namespace["upload_base64_to_storage"]("c2F2ZWQ=", "frames", "png")
                self.assertFalse(os.path.exists(clients[0].upload_file.call_args.args[0]))


class PublicStorageUrlTests(unittest.TestCase):
    def test_r2_video_upload_retries_without_metadata_reads(self):
        base = "https://pub-example.r2.dev"
        for worker in ("api-gateway", "ltx2"):
            with self.subTest(worker=worker):
                first, second = Mock(), Mock()
                first.upload_file.side_effect = RuntimeError("Temporary failure")
                sleeps = []
                namespace = load_uploads(worker, [first, second], sleeps, base)
                with contextlib.redirect_stdout(io.StringIO()):
                    url = namespace["upload_file_to_storage"]("saved.mp4", "capscify/videos")
                self.assertEqual(first.upload_file.call_args, second.upload_file.call_args)
                key = second.upload_file.call_args.args[2]
                self.assertEqual(url, f"{base}/{key}")
                self.assertEqual(sleeps, [2])
                first.head_object.assert_not_called()
                second.head_object.assert_not_called()

    def test_gateway_base64_upload_and_listing_skip_metadata_with_public_base(self):
        base = "https://media.example.test"
        client = Mock()
        namespace = load_uploads("api-gateway", [client, client], [], base)
        image_url = namespace["upload_base64_to_storage"]("c2F2ZWQ=", "frames", "png")
        self.assertEqual(image_url, f"{base}/{client.upload_file.call_args.args[2]}")
        client.list_objects_v2.return_value = {"Contents": [{
            "Key": "frames/opening #1.png", "Size": 17, "LastModified": Mock(),
        }]}
        listed = namespace["storage_list"]({})["files"][0]
        self.assertEqual(listed["url"], f"{base}/frames/opening%20%231.png")
        client.head_object.assert_not_called()

    def test_gateway_listing_falls_back_to_the_filebase_cid_or_empty_url(self):
        for metadata, expected in (({"cid": "saved-cid"}, "https://ipfs.filebase.io/ipfs/saved-cid"), ({}, "")):
            with self.subTest(metadata=metadata):
                client = Mock()
                client.head_object.return_value = {"Metadata": metadata}
                client.list_objects_v2.return_value = {"Contents": [{
                    "Key": "frames/opening.png", "Size": 17, "LastModified": Mock(),
                }]}
                namespace = load_uploads("api-gateway", [client], [])
                self.assertEqual(namespace["storage_list"]({})["files"][0]["url"], expected)

    def test_stable_audio_uses_r2_without_metadata_or_legacy_filebase_urls(self):
        base = "https://pub-example.r2.dev"
        key = "stable-audio/track.wav"
        cases = (
            (base, {}, f"{base}/{key}"),
            ("", {"Cid": "saved-cid"}, "https://ipfs.filebase.io/ipfs/saved-cid"),
            ("", {}, f"https://test-bucket.s3.filebase.com/{key}"),
        )
        for public_base, metadata, expected in cases:
            with self.subTest(base=public_base, metadata=metadata):
                client = Mock()
                client.head_object.return_value = {"Metadata": metadata}
                namespace = load_uploads("stable-audio-open", [], [], public_base)
                with patch.dict(sys.modules, {"boto3": Mock(client=Mock(return_value=client)), "botocore.config": Mock()}):
                    with patch.dict(os.environ, {"BUCKET_NAME": "test-bucket"}):
                        self.assertEqual(namespace["upload_file_to_storage"]("track.wav", key), expected)
                client.upload_file.assert_called_once_with("track.wav", "test-bucket", key)
                if public_base:
                    client.head_object.assert_not_called()
                else:
                    client.head_object.assert_called_once_with(Bucket="test-bucket", Key=key)


if __name__ == "__main__":
    unittest.main()