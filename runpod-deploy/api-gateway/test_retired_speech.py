import runpy
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch


class RetiredSpeechTest(unittest.TestCase):
    def test_legacy_routes_fail_before_any_provider_request(self):
        http = Mock()
        storage = Mock()
        runpod = Mock()
        with patch.dict(sys.modules, {
            "boto3": storage,
            "botocore.config": Mock(),
            "requests": http,
            "runpod": runpod,
        }):
            gateway = runpy.run_path(str(Path(__file__).with_name("handler.py")))

        self.assertNotIn("kokoro", gateway["ENDPOINTS"])
        for route in ("voxai/generate-tts", "workflow/generate-tts", "workflow/full-video"):
            with self.subTest(route=route):
                result = gateway["handler"]({
                    "input": {"route": route, "params": {"text": "Test narration."}},
                })
                self.assertIn("Generate narration with PyAI", result.get("error", ""))
        self.assertEqual(http.mock_calls, [])
        self.assertEqual(storage.mock_calls, [])
