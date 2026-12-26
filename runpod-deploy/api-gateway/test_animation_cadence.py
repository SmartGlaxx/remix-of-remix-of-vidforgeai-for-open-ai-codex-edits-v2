"""Exercise the stitch cadence with FFmpeg, without network or provider jobs."""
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


def ffmpeg(*args):
    return subprocess.check_output(["ffmpeg", "-v", "error", "-y", *args])


def load_stitch(**dependencies):
    functions = {"_ffprobe_duration", "_clip_has_audio", "apply_stitch_watermark",
                 "stitch_cadence_filter", "capscify_stitch_final"}
    tree = ast.parse(Path(__file__).with_name("handler.py").read_text())
    selected = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in functions]
    namespace = dict(os=os, tempfile=tempfile, uuid=uuid, **dependencies)
    exec(compile(ast.Module(body=selected, type_ignores=[]), "handler.py", "exec"), namespace)
    return namespace


class AnimationCadenceTest(unittest.TestCase):
    def hashes(self, video_filter):
        output = ffmpeg("-filter_threads", "1", "-f", "lavfi", "-i", "testsrc2=s=160x90:r=24",
                        "-vf", video_filter, "-f", "framemd5", "-")
        return [line.rsplit(b",", 1)[1].strip() for line in output.splitlines() if not line.startswith(b"#")]

    def test_selects_every_second_drawing_and_preserves_a_partial_final_hold(self):
        cadence = load_stitch()["stitch_cadence_filter"]
        trim = "trim=end_frame=25"
        original = self.hashes(trim)
        self.assertEqual(len(set(original[:24])), 24)
        held = self.hashes(cadence(trim, "frame-by-frame", 160, 90, 0))
        self.assertEqual(held, [original[i // 2 * 2] for i in range(25)])
        self.assertEqual(len(set(held[:24])), 12)
        self.assertEqual(cadence(trim, None, 160, 90, 0), trim)

    def test_holds_eight_poses_per_second_with_repeatable_seeded_offsets(self):
        cadence = load_stitch()["stitch_cadence_filter"]
        trim = "trim=end_frame=25"
        first = self.hashes(cadence(trim, "stop-motion", 160, 90, 0))
        self.assertEqual(len(first), 25)
        self.assertEqual(len(set(first[:24])), 8)
        self.assertEqual(first, [first[i // 3 * 3] for i in range(25)])
        self.assertEqual(first, self.hashes(cadence(trim, "stop-motion", 160, 90, 0)))
        self.assertNotEqual(first, self.hashes(cadence(trim, "stop-motion", 160, 90, 1)))

    def test_stitch_keeps_total_frames_and_identical_audio(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, voice, final = (root / name for name in ("source.mp4", "voice.wav", "final.mp4"))
            ffmpeg("-f", "lavfi", "-i", "testsrc2=s=160x90:r=24", "-frames:v", "25",
                   "-c:v", "libx264", str(source))
            ffmpeg("-f", "lavfi", "-i", "sine=frequency=700:duration=2.5", str(voice))
            def get(url, **_options):
                path = voice if url.endswith("/voice") else source
                return SimpleNamespace(content=path.read_bytes(), raise_for_status=lambda: None)

            stitch = load_stitch(requests=SimpleNamespace(get=get),
                                 upload_file_to_storage=lambda path, _: shutil.copyfile(path, final))["capscify_stitch_final"]
            outputs = {}
            for mode in (None, "frame-by-frame", "stop-motion"):
                with self.subTest(mode=mode):
                    params = {"video_clips": [{"url": "https://saved.test/clip", "shot_index": i} for i in range(2)],
                              "voiceover_url": "https://saved.test/voice", "resolution": "160x90"}
                    if mode:
                        params["animation_type"] = mode
                    result = stitch(params)
                    self.assertEqual(result.get("status"), "success", result)
                    data = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
                        "stream=codec_type,nb_frames,duration,r_frame_rate", "-of", "json", str(final)])
                    streams = {stream["codec_type"]: stream for stream in json.loads(data)["streams"]}
                    self.assertEqual(streams["video"]["nb_frames"], "50")
                    self.assertEqual(streams["video"]["r_frame_rate"], "24/1")
                    outputs[mode] = streams, ffmpeg("-i", str(final), "-map", "0:a", "-f", "s16le", "-")
                    if mode:
                        self.assertEqual(outputs[mode], outputs[None])


if __name__ == "__main__":
    unittest.main()
