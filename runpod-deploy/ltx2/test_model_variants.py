"""Exercise per-job model selection and the spatial path without model weights or GPU."""
import importlib.util
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch


class ModelVariantsTest(unittest.TestCase):
    def setUp(self):
        modules = {name: MagicMock() for name in ("boto3", "requests", "runpod", "botocore.config")}
        self.enterContext(patch.dict(sys.modules, modules))
        self.enterContext(patch.dict(os.environ, {"IMAGE_ARG": "--image"}))
        os.environ.pop("MODEL_ID", None)
        self.spec = importlib.util.spec_from_file_location(
            "ltx_worker", Path(__file__).with_name("handler.py")
        )
        self.worker = self.load_worker()

    def load_worker(self):
        worker = importlib.util.module_from_spec(self.spec)
        self.spec.loader.exec_module(worker)
        return worker

    def test_bf16_default_and_environment_override(self):
        self.assertEqual(self.worker.DEFAULT_MODEL, "ltx-2.5")
        with patch.dict(os.environ, {"MODEL_ID": "ltx-2.3"}):
            self.assertEqual(self.load_worker().DEFAULT_MODEL, "ltx-2.3")

    def test_unknown_model_lists_all_variants_and_legacy_model(self):
        result = self.worker.handler({"input": {"prompt": "A test", "model_id": "unknown"}})
        self.assertEqual(result["status"], "error")
        self.assertIn("(supported: ['ltx-2.3', 'ltx-2.5', 'ltx-2.5-fp8', 'ltx-2.5-nvfp4'])", result["error"])

    def test_each_model_routes_to_the_same_spatial_path_with_its_transformer(self):
        cases = (
            (None, "ltx-2.5", "bf16", None),
            ("ltx-2.5-nvfp4", "ltx-2.5-nvfp4", "nvfp4", "nvfp4-prequant"),
            ("ltx-2.5-fp8", "ltx-2.5-fp8", "bf16", "fp8-cast"),
        )
        worker = self.worker
        for requested, expected, precision, quantization in cases:
            with self.subTest(model=expected), tempfile.TemporaryDirectory() as tmp:
                weights = Path(tmp) / "volume" / "ltx25"
                paths = {
                    key: weights / rel for key, rel in worker.MODELS["ltx-2.5"]["args"].items()
                }
                paths["transformer"] = weights / (
                    f"diffusion_models/ltx-2.5-22b-distilled-transformer-{precision}.safetensors"
                )
                for path in paths.values():
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.touch()
                inp = {
                    "prompt": "A test", "resolution": "720p", "duration_seconds": 10, "seed": 7,
                    "first_frame_url": "https://example.com/first.jpg",
                    "last_frame_url": "https://example.com/last.jpg",
                    "spatial_frames": 240, "audio_enabled": False,
                }
                if requested is not None:
                    inp["model_id"] = requested

                def fake_pipeline(cmd, *, timeout):
                    if "--output-path" in cmd:
                        Path(cmd[cmd.index("--output-path") + 1]).touch()

                with (
                    patch.object(worker, "VOLUME_ROOT", str(weights.parent)),
                    patch.object(worker.tempfile, "gettempdir", return_value=tmp),
                    patch.object(worker, "download_file", side_effect=lambda url, path, **kw: path),
                    patch.object(worker, "run_cmd", side_effect=fake_pipeline) as run,
                    patch.object(worker, "spatial_encode") as spatial,
                    patch.object(worker, "ffprobe_info", return_value={
                        "has_video": True, "has_audio": False, "audio_codec": None, "duration": 10,
                    }),
                    patch.object(worker, "upload_file_to_storage", return_value="https://example.com/output"),
                ):
                    result = worker.handler({"input": inp})

                self.assertEqual(result["status"], "success", result)
                self.assertEqual(result["output"]["model_used"], expected)
                pipeline = run.call_args_list[0].args[0]
                work_dir = Path(pipeline[pipeline.index("--output-path") + 1]).parent
                for component, path in paths.items():
                    self.assertEqual(pipeline[pipeline.index(worker.flag(component)) + 1], str(path))
                if quantization is None:
                    self.assertNotIn("--quantization", pipeline)
                else:
                    self.assertEqual(pipeline[-2:], ["--quantization", quantization])
                images = [pipeline[i + 1:i + 4] for i, arg in enumerate(pipeline) if arg == "--image"]
                first, last = [str(work_dir / f"{edge}_frame.jpg") for edge in ("first", "last")]
                self.assertEqual(images, [[first, "0", "1.0"], [last, "240", "1.0"]])
                spatial.assert_called_once_with(
                    str(work_dir / "raw.mp4"), first, last, str(work_dir / "final.mp4"),
                    1280, 720, 241, 240,
                )
                self.assertIn("reverse", run.call_args_list[1].args[0])


if __name__ == "__main__":
    unittest.main()
