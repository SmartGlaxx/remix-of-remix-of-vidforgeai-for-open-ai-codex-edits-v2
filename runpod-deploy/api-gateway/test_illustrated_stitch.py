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
    def test_selected_fade_changes_only_the_marked_join_without_losing_frames(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            sources = {}
            for color in ("red", "blue", "green", "yellow"):
                path = root / f"{color}.mp4"
                subprocess.check_call(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi",
                                       "-i", f"color={color}:s=160x90:r=24:d=1", "-c:v", "libx264", str(path)])
                sources[f"https://saved.test/{color}"] = path.read_bytes()
            audio = root / "voice.wav"
            subprocess.check_call(["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi",
                                   "-i", "sine=frequency=700:duration=4", str(audio)])
            sources["https://saved.test/voice"] = audio.read_bytes()

            def get(url, **_options):
                return SimpleNamespace(content=sources[url], raise_for_status=lambda: None)

            final = root / "final.mp4"
            names = {"_ffprobe_duration", "_decoded_narration_duration", "narrated_frame_counts", "apply_stitch_watermark", "capscify_stitch_final"}
            tree = ast.parse(Path(__file__).with_name("handler.py").read_text())
            selected = ast.Module(body=[node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
            namespace = {"os": os, "tempfile": tempfile, "uuid": uuid, "requests": SimpleNamespace(get=get),
                         "upload_file_to_storage": lambda path, _prefix: shutil.copyfile(path, final)}
            exec(compile(selected, "handler.py", "exec"), namespace)
            for fade in ("black", "white"):
                with self.subTest(fade=fade):
                    clips = [{"url": f"https://saved.test/{color}", "shot_index": i, "narration_frames": 24}
                             for i, color in enumerate(("red", "blue", "green", "yellow"))]
                    clips[0]["fade_out"] = clips[1]["fade_in"] = fade
                    result = namespace["capscify_stitch_final"]({
                        "video_clips": clips, "voiceover_url": "https://saved.test/voice",
                        "narrated_cuts": True, "preserve_clip_audio": False, "resolution": "160x90",
                    })
                    self.assertEqual(result.get("status"), "success", result)
                    pixels = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(final),
                                                      "-vf", "scale=2:2", "-pix_fmt", "rgb24", "-f", "rawvideo", "-"])
                    self.assertEqual(len(pixels), 96 * 12)
                    for index in (23, 24):
                        pixel = pixels[index * 12:index * 12 + 3]
                        self.assertTrue(max(pixel) <= 6 if fade == "black" else min(pixel) >= 245, tuple(pixel))
                    # Blue goes directly to green at the unmarked join.
                    self.assertGreater(pixels[47 * 12 + 2], 220)
                    self.assertGreater(pixels[48 * 12 + 1], 100)
                    audio_duration = subprocess.check_output(["ffprobe", "-v", "error", "-select_streams", "a:0",
                                                              "-show_entries", "stream=duration", "-of", "csv=p=0", str(final)])
                    self.assertAlmostEqual(float(audio_duration), 4.0, places=2)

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

            names = {"_ffprobe_duration", "_decoded_narration_duration", "narrated_frame_counts", "illustrated_filter", "apply_stitch_watermark", "capscify_stitch_final"}
            tree = ast.parse(Path(__file__).with_name("handler.py").read_text())
            selected = ast.Module(body=[node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
            namespace = {"os": os, "tempfile": tempfile, "uuid": uuid, "requests": SimpleNamespace(get=get),
                         "upload_file_to_storage": lambda path, _prefix: shutil.copyfile(path, final)}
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

            names = {"_ffprobe_duration", "_decoded_narration_duration", "narrated_frame_counts", "illustrated_filter", "apply_stitch_watermark", "capscify_stitch_final"}
            tree = ast.parse(Path(__file__).with_name("handler.py").read_text())
            selected = ast.Module(body=[node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
            namespace = {"os": os, "tempfile": tempfile, "uuid": uuid, "requests": SimpleNamespace(get=get),
                         "upload_file_to_storage": lambda path, _prefix: shutil.copyfile(path, final)}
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

    def test_mp3_one_frame_difference_extends_final_still(self):
        """A 719-frame plan fits 720 measured frames without changing animation."""
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            clip, image, audio, final = [root / name for name in ("shot.mp4", "image.png", "voice.mp3", "final.mp4")]

            def render(*args):
                return subprocess.check_output(["ffmpeg", "-loglevel", "error", "-y", *args])

            render("-f", "lavfi", "-i", "color=c=red:s=160x90:r=24:d=2", "-c:v", "libx264", str(clip))
            render("-f", "lavfi", "-i", "color=c=blue:s=160x90:r=24", "-frames:v", "1", str(image))
            render("-f", "lavfi", "-i", "sine=frequency=700:sample_rate=48000:duration=30",
                   "-c:a", "libmp3lame", "-b:a", "128k", str(audio))
            sources = {f"https://saved.test/{path.name}": path.read_bytes() for path in (clip, image, audio)}

            def get(url, **_options):
                return SimpleNamespace(content=sources[url], raise_for_status=lambda: None)

            names = {"_ffprobe_duration", "_decoded_narration_duration", "narrated_frame_counts", "illustrated_filter", "apply_stitch_watermark", "capscify_stitch_final"}
            tree = ast.parse(Path(__file__).with_name("handler.py").read_text())
            selected = ast.Module(body=[node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
            namespace = {"os": os, "tempfile": tempfile, "uuid": uuid, "requests": SimpleNamespace(get=get),
                         "upload_file_to_storage": lambda path, _prefix: shutil.copyfile(path, final)}
            exec(compile(selected, "handler.py", "exec"), namespace)
            self.assertEqual(namespace["_decoded_narration_duration"](str(audio)), 30.0)
            timeline = [216, 216, 72, 72, 72, 71]
            self.assertEqual(sum(timeline), 719)
            clips = [{"url": "https://saved.test/shot.mp4", "shot_index": 0,
                      "words": 9, "narration_frames": timeline[0]}]
            clips += [{"url": "https://saved.test/image.png", "shot_index": index,
                       "words": 9 if index == 1 else 3, "narration_frames": timeline[index],
                       "still_motion": "hold"} for index in range(1, 6)]
            planned_animation = timeline[0] / 24
            result = namespace["capscify_stitch_final"]({
                "video_clips": clips, "voiceover_url": "https://saved.test/voice.mp3",
                "narrated_cuts": True, "preserve_clip_audio": False, "resolution": "160x90",
            })
            self.assertEqual(result.get("status"), "success", result)
            self.assertEqual(result["output"]["planned_animation_seconds"], planned_animation)
            self.assertEqual(result["output"]["animation_seconds"], planned_animation)
            self.assertEqual(result["output"]["illustrated_seconds"], 21)
            probe = json.loads(subprocess.check_output([
                "ffprobe", "-v", "error", "-show_entries", "stream=codec_type,codec_name,nb_frames,duration",
                "-of", "json", str(final),
            ]))
            streams = {stream["codec_type"]: stream for stream in probe["streams"]}
            self.assertEqual(int(streams["video"]["nb_frames"]), 720)
            self.assertAlmostEqual(float(streams["audio"]["duration"]), 30.0, places=2)

    def test_frame_tolerance_and_errors_use_planned_and_measured_counts(self):
        with tempfile.TemporaryDirectory() as directory:
            audio = Path(directory) / "voice.mp3"
            subprocess.check_output([
                "ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i",
                "sine=frequency=700:sample_rate=48000:duration=30",
                "-c:a", "libmp3lame", "-b:a", "128k", str(audio),
            ])
            names = {"_ffprobe_duration", "_decoded_narration_duration", "narrated_frame_counts"}
            tree = ast.parse(Path(__file__).with_name("handler.py").read_text())
            selected = ast.Module(body=[node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
            namespace = {}
            exec(compile(selected, "handler.py", "exec"), namespace)
            count_frames = namespace["narrated_frame_counts"]

            def clips_with_final_still(final_frames):
                return [{"narration_frames": 24},
                        {"narration_frames": final_frames, "still_motion": "hold"}]

            self.assertEqual(count_frames(str(audio), clips_with_final_still(694)), [24, 696])
            self.assertEqual(count_frames(str(audio), clips_with_final_still(698)), [24, 696])

            for clips, planned in ((clips_with_final_still(693), 717),
                                   (clips_with_final_still(699), 723),
                                   ([{"narration_frames": 24}, {"narration_frames": 695}], 719)):
                with self.subTest(planned=planned):
                    with self.assertRaises(ValueError) as raised:
                        count_frames(str(audio), clips)
                    message = str(raised.exception)
                    self.assertIn(f"{planned} planned frames", message)
                    self.assertIn("720 measured frames", message)


    def test_finished_scenes_keep_narration_and_discard_ltx_audio(self):
        import array
        import math
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            clip, image, voice = [root / name for name in ("raw-ltx.mp4", "still.png", "narrator.wav")]
            def ffmpeg(*args):
                return subprocess.check_output(["ffmpeg", "-loglevel", "error", "-y", *args])
            ffmpeg("-f", "lavfi", "-i", "color=c=red:s=160x90:r=24:d=2",
                   "-f", "lavfi", "-i", "sine=frequency=400:duration=2",
                   "-c:v", "libx264", "-c:a", "aac", "-shortest", str(clip))
            ffmpeg("-f", "lavfi", "-i", "color=c=blue:s=160x90", "-frames:v", "1", str(image))
            ffmpeg("-f", "lavfi", "-i", "sine=frequency=800:duration=2", str(voice))
            sources = {f"https://saved.test/{path.name}": path.read_bytes() for path in (clip, image, voice)}
            completed = []
            def upload(path, _prefix):
                saved = root / f"complete-{len(completed)}.mp4"
                shutil.copyfile(path, saved)
                url = f"https://saved.test/{saved.name}"
                sources[url] = saved.read_bytes()
                completed.append(saved)
                return url
            namespace = {"os":os, "tempfile":tempfile, "uuid":uuid,
                         "requests":SimpleNamespace(get=lambda url, **_: SimpleNamespace(content=sources[url], raise_for_status=lambda:None)),
                         "upload_file_to_storage":upload}
            names = {"_ffprobe_duration", "_decoded_narration_duration", "narrated_frame_counts", "illustrated_filter", "_clip_has_audio", "apply_stitch_watermark", "capscify_stitch_final"}
            tree = ast.parse(Path(__file__).with_name("handler.py").read_text())
            selected = ast.Module(body=[node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name in names], type_ignores=[])
            exec(compile(selected, "handler.py", "exec"), namespace)
            render = namespace["capscify_stitch_final"]
            scenes = []
            for index, source in enumerate((clip, image)):
                result = render({"video_clips":[{"url":f"https://saved.test/{source.name}", "shot_index":0,
                          "narration_frames":48, **({"still_motion":"pan"} if index else {})}],
                          "voiceover_url":"https://saved.test/narrator.wav", "narrated_cuts":True,
                          "preserve_clip_audio":False, "resolution":"160x90"})
                self.assertEqual(result.get("status"), "success", result)
                scenes.append({"url":result["output"]["final_video_url"], "shot_index":index})
            result = render({"video_clips":list(reversed(scenes)), "preserve_clip_audio":True, "resolution":"160x90"})
            self.assertEqual(result.get("status"), "success", result)
            final = completed[-1]
            metadata = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(final)]))
            streams = {stream["codec_type"]:stream for stream in metadata["streams"]}
            self.assertEqual(int(streams["video"]["nb_frames"]), 96)
            self.assertLess(abs(float(streams["video"]["duration"])-float(streams["audio"]["duration"])), 0.1)
            raw = ffmpeg("-i", str(final), "-map", "0:a:0", "-ar", "8000", "-ac", "1", "-f", "s16le", "-")
            samples = array.array("h", raw)
            def energy(values, frequency):
                sine = sum(value*math.sin(2*math.pi*frequency*i/8000) for i,value in enumerate(values))
                cosine = sum(value*math.cos(2*math.pi*frequency*i/8000) for i,value in enumerate(values))
                return sine*sine + cosine*cosine
            for second in (0,2):
                window = samples[int((second+0.3)*8000):int((second+1.3)*8000)]
                self.assertGreater(energy(window,800), 100*energy(window,400))


if __name__ == "__main__":
    unittest.main()
