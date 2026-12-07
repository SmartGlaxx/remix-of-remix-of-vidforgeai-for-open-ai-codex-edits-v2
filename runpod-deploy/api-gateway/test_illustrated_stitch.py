"""Combine generated video and a camera move over an image with real FFmpeg."""
import ast
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
import uuid


class IllustratedStitchTest(unittest.TestCase):
    def test_still_and_video_follow_one_audio_track(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            clip, image, audio, final = [root / name for name in ("shot.mp4", "image.png", "voice.wav", "final.mp4")]

            def render(*args):
                return subprocess.check_output(["ffmpeg", "-loglevel", "error", "-y", *args])

            render("-f", "lavfi", "-i", "testsrc2=s=160x90:r=24:d=1.5", "-c:v", "libx264", str(clip))
            render("-f", "lavfi", "-i", "testsrc=s=180x120", "-frames:v", "1", "-threads", "1", str(image))
            render("-f", "lavfi", "-i", "sine=frequency=700:duration=2", str(audio))
            sources = {f"https://saved.test/{path.name}": path.read_bytes() for path in (clip, image, audio)}
            def get(url, **_options):
                return SimpleNamespace(content=sources[url], raise_for_status=lambda: None)

            names = {"_ffprobe_duration", "narrated_frame_counts", "illustrated_filter", "capscify_stitch_final"}
            tree = ast.parse(Path(__file__).with_name("handler.py").read_text())
            selected = ast.Module(body=[node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
            namespace = {"os": os, "tempfile": tempfile, "uuid": uuid, "requests": SimpleNamespace(get=get),
                         "upload_file_to_filebase": lambda path, _prefix: shutil.copyfile(path, final)}
            exec(compile(selected, "handler.py", "exec"), namespace)
            result = namespace["capscify_stitch_final"]({
                "video_clips": [
                    {"url": "https://saved.test/image.png", "shot_index": 1, "words": 1, "still_motion": "pan"},
                    {"url": "https://saved.test/shot.mp4", "shot_index": 0, "words": 1},
                ],
                "voiceover_url": "https://saved.test/voice.wav", "narrated_cuts": True,
                "preserve_clip_audio": False, "resolution": "160x90",
            })
            self.assertEqual(result.get("status"), "success", result)
            probe = json.loads(subprocess.check_output([
                "ffprobe", "-v", "error", "-show_entries", "stream=codec_type,nb_frames,duration",
                "-of", "json", str(final),
            ]))
            streams = {stream["codec_type"]: stream for stream in probe["streams"]}
            self.assertEqual(int(streams["video"]["nb_frames"]), 48)
            self.assertAlmostEqual(float(streams["audio"]["duration"]), 2.0, places=2)

    def test_mixed_thirty_second_export_uses_saved_ten_second_allowance(self):
        """The old two-five-second selection became 18s; the saved plan uses 9s + stills."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            clip, image, audio, final = [root / name for name in ("shot.mp4", "image.png", "voice.wav", "final.mp4")]

            def render(*args):
                return subprocess.check_output(["ffmpeg", "-loglevel", "error", "-y", *args])

            render("-f", "lavfi", "-i", "color=c=red:s=160x90:r=24:d=2", "-c:v", "libx264", str(clip))
            render("-f", "lavfi", "-i", "color=c=blue:s=160x90:r=24", "-frames:v", "1", str(image))
            render("-f", "lavfi", "-i", "sine=frequency=700:duration=30", str(audio))
            sources = {f"https://saved.test/{path.name}": path.read_bytes() for path in (clip, image, audio)}

            def get(url, **_options):
                return SimpleNamespace(content=sources[url], raise_for_status=lambda: None)

            names = {"_ffprobe_duration", "narrated_frame_counts", "illustrated_filter", "capscify_stitch_final"}
            tree = ast.parse(Path(__file__).with_name("handler.py").read_text())
            selected = ast.Module(body=[node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
            namespace = {"os": os, "tempfile": tempfile, "uuid": uuid, "requests": SimpleNamespace(get=get),
                         "upload_file_to_filebase": lambda path, _prefix: shutil.copyfile(path, final)}
            exec(compile(selected, "handler.py", "exec"), namespace)
            timeline = [216, 216, 72, 72, 72, 72]
            clips = [{"url": "https://saved.test/shot.mp4", "shot_index": 0,
                      "words": 9, "narration_frames": timeline[0]}]
            clips += [{"url": "https://saved.test/image.png", "shot_index": index,
                       "words": 9 if index == 1 else 3, "narration_frames": timeline[index],
                       "still_motion": "hold"} for index in range(1, 6)]
            planned_animation = timeline[0] / 24
            self.assertEqual(planned_animation, 9)
            self.assertLessEqual(planned_animation, 10)
            result = namespace["capscify_stitch_final"]({
                "video_clips": clips, "voiceover_url": "https://saved.test/voice.wav",
                "narrated_cuts": True, "preserve_clip_audio": False, "resolution": "160x90",
            })
            self.assertEqual(result.get("status"), "success", result)
            self.assertEqual(result["output"]["animation_seconds"], planned_animation)
            self.assertEqual(result["output"]["illustrated_seconds"], 21)
            probe = json.loads(subprocess.check_output([
                "ffprobe", "-v", "error", "-show_entries", "stream=codec_type,nb_frames,duration",
                "-of", "json", str(final),
            ]))
            streams = {stream["codec_type"]: stream for stream in probe["streams"]}
            self.assertEqual(int(streams["video"]["nb_frames"]), 720)
            self.assertAlmostEqual(float(streams["audio"]["duration"]), 30.0, places=2)

            def center_pixel(seconds):
                raw = subprocess.check_output([
                    "ffmpeg", "-loglevel", "error", "-ss", str(seconds), "-i", str(final),
                    "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
                ])
                offset = ((45 * 160) + 80) * 3
                return tuple(raw[offset:offset + 3])

            before_cut = center_pixel(8.9)
            after_cut = center_pixel(9.1)
            self.assertGreater(before_cut[0], 200)
            self.assertLess(before_cut[2], 60)
            self.assertLess(after_cut[0], 60)
            self.assertGreater(after_cut[2], 200)


if __name__ == "__main__":
    unittest.main()
