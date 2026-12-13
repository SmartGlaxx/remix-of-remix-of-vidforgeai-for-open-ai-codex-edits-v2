"""Exercise the storage-only path with fake SDKs and no network."""
import importlib.util
from pathlib import Path
import sys
import unittest
from unittest.mock import MagicMock, patch


class StorageProbeTest(unittest.TestCase):
    def setUp(self):
        modules = {name: MagicMock() for name in ("boto3", "requests", "runpod", "botocore.config")}
        self.enterContext(patch.dict(sys.modules, modules))
        spec = importlib.util.spec_from_file_location("ltx_handler", Path(__file__).with_name("handler.py"))
        self.worker = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.worker)
        self.worker.BUCKET_PUBLIC_BASE_URL = "https://pub-example.r2.dev"
        self.worker.S3_BUCKET = "test-bucket"
        self.client = modules["boto3"].client.return_value
        self.client.meta.endpoint_url = "https://example.r2.cloudflarestorage.com"
        self.client.head_object.return_value = {"ContentLength": 32}
        self.response = modules["requests"].get.return_value.__enter__.return_value
        self.response.status_code = 200

        def save(path, bucket, key):
            self.response.raw.read.return_value = Path(path).read_bytes()

        self.client.upload_file.side_effect = save

    def probe(self):
        return self.worker.handler({"input": {"action": "storage_probe"}})

    def test_verified_without_prompt_or_model(self):
        result = self.probe()
        self.assertEqual(result["status"], "success")
        details = result["output"]
        self.assertEqual(details["provider"], "r2")
        self.assertTrue(details["key"].startswith("capscify/videos/"))
        self.client.head_object.assert_called_once_with(Bucket="test-bucket", Key=details["key"])
        self.assertEqual(details["url"], self.worker.BUCKET_PUBLIC_BASE_URL + "/" + details["key"])
        self.response.raw.read.assert_called_once_with(33)

    def test_stale_destination_is_identified_before_upload(self):
        self.client.meta.endpoint_url = "https://s3.filebase.com"
        self.assertEqual(self.probe()["output"]["provider"], "filebase")
        self.client.upload_file.assert_not_called()

    def test_missing_object(self):
        self.client.head_object.side_effect = RuntimeError("private details")
        result = self.probe()
        self.assertIn("signed HEAD failed", result["error"])
        self.assertNotIn("private details", str(result))
        self.worker.requests.get.assert_not_called()

    def test_public_404(self):
        self.response.status_code = 404
        result = self.probe()
        self.assertEqual(result["status"], "error")
        self.assertEqual(result["output"]["http_status"], 404)

    def test_wrong_body(self):
        self.response.raw.read.side_effect = lambda n: b"wrong"
        self.assertIn("public GET failed", self.probe()["error"])
