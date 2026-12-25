import runpy
import sys
import unittest
from pathlib import Path
from unittest.mock import Mock, patch


class LtxSubmissionTest(unittest.TestCase):
    def setUp(self):
        self.http = Mock()
        with patch.dict(sys.modules, {
            "boto3": Mock(),
            "botocore.config": Mock(),
            "requests": self.http,
            "runpod": Mock(),
        }):
            self.gateway = runpy.run_path(str(Path(__file__).with_name("handler.py")))
        self.http.post.return_value.json.return_value = {"id": "provider-job"}
        self.http.get.return_value.json.return_value = {
            "status": "COMPLETED",
            "output": {"url": "https://example.test/made.mp4"},
        }

    def test_image_only_call_does_not_start_an_ltx_job(self):
        result = self.gateway["voxai_generate_image"]({"prompt": "An illustration"})
        self.assertEqual(result["status"], "success")
        self.http.post.assert_called_once()
        url = self.http.post.call_args.args[0]
        self.assertTrue(url.endswith(f"/{self.gateway['ENDPOINTS']['zimage']}/run"))

    def test_six_capscify_clips_submit_only_six_ltx_requests(self):
        generate = self.gateway["capscify_generate_video"]
        with patch.dict(generate.__globals__, {
            "extract_last_frame": Mock(return_value="last.png"),
            "upload_file_to_storage": Mock(return_value="https://example.test/last.png"),
        }):
            for index in range(6):
                result = generate({"prompt": f"Clip {index}", "duration_seconds": 10, "seed": index})
                self.assertEqual(result["output"]["ltxv_job_id"], "provider-job")

        self.assertEqual(self.http.post.call_count, 6)
        for index, call in enumerate(self.http.post.call_args_list):
            self.assertTrue(call.args[0].endswith(f"/{self.gateway['ENDPOINTS']['ltxv']}/run"))
            self.assertEqual(call.kwargs["json"]["input"], {
                "prompt": f"Clip {index}",
                "negative_prompt": "worst quality, inconsistent motion, blurry, jittery, distorted, text, watermark, logo",
                "width": 832, "height": 480, "num_frames": 233, "num_inference_steps": 8, "fps": 24, "seed": index,
            })
