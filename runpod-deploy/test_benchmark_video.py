import importlib.util
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import Mock, patch

from benchmark_video import metadata, public_url, upload_video


def load(name):
    path = Path(__file__).with_name(name) / "handler.py"
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


ltx = load("ltxv-13b")
f1 = load("framepack")


class BenchmarkContractTest(unittest.TestCase):
    basic = {"prompt": "Point at a chart", "image_url": "https://images.example/start.png", "seed": 42}

    def test_exact_clip_durations(self):
        for duration, ltx_frames, ltx_window, f1_frames, sections in [
            (10, 240, 241, 300, 9), (15, 360, 361, 450, 13), (20, 480, 481, 600, 17),
        ]:
            with self.subTest(duration=duration):
                job = {**self.basic, "duration_seconds": duration}
                a = ltx.parse_input(job)
                b = f1.parse_input(job)
                self.assertEqual((a["frames"], a["sampling_frames"]), (ltx_frames, ltx_window))
                self.assertEqual((b["frames"], b["sections"]), (f1_frames, sections))
                self.assertEqual((a["width"], a["height"], b["width"], b["height"]), (1280, 704, 1280, 704))
                self.assertEqual(ltx.parse_input({**job, "fps": 30})["frames"], f1_frames)

    def test_invalid_inputs_and_legacy_frame_rounding(self):
        for worker in (ltx, f1):
            for override in [{"duration_seconds": 12}, {"seed": -1}, {"cpu_offload": "true"}, {"last_frame_url": "https://image/end"}]:
                with self.subTest(worker=worker.MODEL, override=override), self.assertRaises(ValueError):
                    worker.parse_input({**self.basic, **override})
        self.assertEqual(ltx.parse_input({**self.basic, "num_frames": 100})["frames"], 97)
        self.assertEqual(ltx.parse_input(self.basic)["image_strength"], 1.0)
        with self.assertRaises(ValueError):
            ltx.parse_input({**self.basic, "image_strength": 1.1})

    def test_metadata(self):
        payload = metadata(ltx.MODEL, ltx.parse_input({**self.basic, "cpu_offload": True}), 120.2, 42_000_000_000, fp8_enabled=True)
        self.assertEqual(payload, {
            "model_used": ltx.MODEL, "peak_vram_gb": 42.0, "generation_seconds": 120.2,
            "resolution": "1280x704", "fps": 24, "frames": 240, "seed": 42,
            "offload_used": True, "fp8_enabled": True, "format": "mp4", "duration": 10.0,
        })

    def test_no_retry_and_exact_error(self):
        for worker in (ltx, f1):
            error = "CUDA out of memory. Tried to allocate 32.00 MiB."
            with patch.object(worker, "run_video", side_effect=RuntimeError(error)) as run:
                self.assertEqual(worker.handler({"input": self.basic}), {"status": "error", "error": error})
                run.assert_called_once()

    def test_r2_public_url(self):
        self.assertEqual(public_url("https://vid.example/media/", "benchmarks/framepack/test x.mp4"),
                         "https://vid.example/media/benchmarks/framepack/test%20x.mp4")
        with self.assertRaises(ValueError):
            public_url("", "test.mp4")

    def test_r2_upload_uses_public_base_without_metadata(self):
        client = Mock()
        s3 = Mock(return_value=client)
        mocks = {
            "boto3": types.SimpleNamespace(client=s3),
            "boto3.s3.transfer": types.SimpleNamespace(S3UploadFailedError=type("UploadError", (Exception,), {})),
            "botocore.config": types.SimpleNamespace(Config=Mock()),
            "botocore.exceptions": types.SimpleNamespace(BotoCoreError=type("CoreError", (Exception,), {}), ClientError=type("ClientError", (Exception,), {})),
        }
        env = dict(BUCKET_ENDPOINT_URL="https://account.r2.cloudflarestorage.com", BUCKET_ACCESS_KEY_ID="test",
                   BUCKET_SECRET_ACCESS_KEY="test", BUCKET_NAME="bench",
                   BUCKET_PUBLIC_BASE_URL="https://vid.example/media/")
        with patch.dict(sys.modules, mocks), patch.dict("os.environ", env):
            url = upload_video("/tmp/clip.mp4", "framepack")
        filename, bucket, key = client.upload_file.call_args.args
        self.assertEqual((filename, bucket, url), ("/tmp/clip.mp4", "bench", f"https://vid.example/media/{key}"))
        self.assertTrue(key.startswith("benchmarks/framepack/"))
        self.assertEqual(s3.call_args.kwargs["endpoint_url"], env["BUCKET_ENDPOINT_URL"])
        client.head_object.assert_not_called()


if __name__ == "__main__":
    unittest.main()
