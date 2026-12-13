"""Real FFmpeg, synthetic rasters, no model or network."""
import importlib.util
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import MagicMock, patch


@unittest.skipUnless(shutil.which("ffmpeg"), "requires ffmpeg")
class SpatialEncodingTest(unittest.TestCase):
    def setUp(self):
        modules = {name: MagicMock() for name in ("boto3", "requests", "runpod", "botocore.config")}
        with patch.dict(sys.modules, modules):
            spec = importlib.util.spec_from_file_location("worker", Path(__file__).with_name("handler.py"))
            worker = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(worker)
        self.worker = worker

    def test_narration_resampling_preserves_both_board_edges(self):
        worker = self.worker
        with tempfile.TemporaryDirectory() as tmp:
            first, last, raw, out = [str(Path(tmp) / name) for name in ("a.ppm", "b.ppm", "raw.mp4", "out.mp4")]
            for path, color in [(first, 0), (last, 255)]:
                Path(path).write_bytes(b"P6\n96 64\n255\n" + bytes([color]) * (96 * 64 * 3))
            subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                            "color=gray:s=96x64:r=24", "-frames:v", "121", raw], check=True)
            for count in [85, 120, 157]:
                worker.spatial_encode(raw, first, last, out, 96, 54, 121, count)
                pixels = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i", out,
                                                  "-pix_fmt", "gray", "-f", "rawvideo", "-"])
                levels = pixels[::96*54]
                self.assertEqual(len(levels), count)
                self.assertLess(levels[0], 4)
                self.assertGreater(levels[-1], 251)
                self.assertTrue(100 < levels[count // 2] < 150)
                self.assertLess(levels[0], levels[1])
                self.assertLess(levels[-2], levels[-1])

    def test_six_clips_share_five_decoded_boundaries(self):
        # Isolate codec drift at the joins with three moving markers.
        # This does not test generative motion or character identity.
        with tempfile.TemporaryDirectory() as tmp:
            raw = str(Path(tmp) / "raw.mp4")
            subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                            "testsrc2=s=160x96:r=24", "-frames:v", "121", raw], check=True)
            plates = []
            for i in range(7):
                plate = Path(tmp) / f"board-{i}.ppm"
                pixels = bytearray([70] * 160 * 90 * 3)
                for who, x in enumerate([10+6*i, 70+2*i, 135-5*i]):
                    for row in range(20, 72):
                        for col in range(x, x+10):
                            pixels[(160*row+col)*3+who] = 240
                plate.write_bytes(b"P6\n160 90\n255\n"+pixels)
                plates.append(str(plate))
            streams = []
            for i in range(6):
                out = str(Path(tmp) / f"clip-{i}.mp4")
                self.worker.spatial_encode(raw, plates[i], plates[i+1], out, 160, 90, 121, 120)
                streams.append(f"file '{out}'")
            manifest = Path(tmp) / "concat.txt"
            manifest.write_text("\n".join(streams))
            decoded = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-f", "concat",
                "-safe", "0", "-i", str(manifest), "-pix_fmt", "rgb24", "-f", "rawvideo", "-"])
            size = 160*90*3
            self.assertEqual(len(decoded), 720*size)
            for join in range(120, 720, 120):
                a = decoded[(join-1)*size:join*size]
                b = decoded[join*size:(join+1)*size]
                self.assertLess(sum(abs(x-y) for x,y in zip(a,b))/size, 2.0)
