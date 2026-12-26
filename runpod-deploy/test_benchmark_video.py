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

    def test_paired_conditions_and_export_use_the_sampled_endpoint(self):
        params = ltx.parse_input({**self.basic, "end_image_url": "https://images.example/end.png"})
        condition = Mock(side_effect=lambda **kwargs: kwargs)
        self.assertEqual(ltx.keyframe_conditions(condition, params, "start", "end"), [
            {"image": "start", "frame_index": 0, "strength": 1.0},
            {"image": "end", "frame_index": 240, "strength": 1.0},
        ])
        sampled = list(range(241))
        paired = ltx.export_frames(sampled, params, "start", "end")
        self.assertEqual((len(paired), paired[0], paired[-2], paired[-1]), (240, "start", 239, "end"))
        self.assertEqual(len(paired) / params["fps"], 10)
        self.assertEqual(ltx.export_frames(sampled, params, "start", None), sampled[:240])
        self.assertEqual(ltx.keyframe_conditions(condition, params, "start", None), [
            {"image": "start", "frame_index": 0, "strength": 1.0},
        ])

    def test_invalid_end_url_rejected_before_downloading_or_loading_the_model(self):
        with patch.object(ltx, "download_image") as download, patch.object(ltx, "run_video") as run:
            job = {"input": {**self.basic, "end_image_url": "http://images.example/end.png"}}
            self.assertEqual(ltx.handler(job), {"status": "error", "error": "end_image_url must be an HTTPS image URL."})
            download.assert_not_called()
            run.assert_not_called()

    def test_paired_job_loads_the_end_image_and_forwards_it_to_generation(self):
        with patch.object(ltx, "download_image", return_value="decoded end") as download, patch.object(ltx, "run_video") as run:
            job = {"input": {**self.basic, "end_image_url": "https://images.example/end.png"}}
            ltx.handler(job)
            download.assert_called_once_with(job["input"]["end_image_url"])
            self.assertEqual(run.call_args.args[3], self.basic["image_url"])
            self.assertEqual(run.call_args.args[5].keywords, {"end_image": "decoded end"})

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
