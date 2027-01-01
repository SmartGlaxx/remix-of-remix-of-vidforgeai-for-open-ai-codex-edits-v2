from array import array
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from video_speed import export_video_speed, retime_video, retime_srt


def ffmpeg(*args):
    return subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)],
                          check=True, capture_output=True).stdout


def probe(path):
    return json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_format",
                                               "-show_streams", "-of", "json", str(path)]))


class VideoSpeedTests(unittest.TestCase):
    def test_faster_and_slower_video_keep_audio_pitch_and_retime_caption_track(self):
        with TemporaryDirectory() as directory:
            path = Path(directory)
            source = path / "original.mp4"
            subtitle = path / "original.srt"
            subtitle.write_text("1\n00:00:01,400 --> 00:00:02,800\nTokyo · Lagos · Wien · 新加坡\n")
            ffmpeg("-f", "lavfi", "-i", "testsrc2=s=160x90:r=30:d=4.2",
                   "-f", "lavfi", "-i", "sine=frequency=440:duration=4.2",
                   "-i", subtitle, "-c:v", "libx264", "-c:a", "aac", "-c:s", "mov_text", source)
            for rate in (0.65, 1.4, 1.5):
                with self.subTest(rate=rate):
                    output = path / f"speed-{rate}.mp4"
                    retime_video(source, output, rate)
                    media = probe(output)
                    self.assertAlmostEqual(float(media["format"]["duration"]), 4.2 / rate, delta=0.04)
                    video, audio, caption = media["streams"]
                    self.assertEqual((video["width"], video["height"]), (160, 90))
                    self.assertAlmostEqual(float(video["duration"]), float(audio["duration"]), delta=0.04)
                    self.assertEqual(caption["codec_name"], "mov_text")
                    rendered_srt = ffmpeg("-i", output, "-map", "0:s:0", "-f", "srt", "-").decode()
                    expected = retime_srt(subtitle.read_text(), rate).splitlines()
                    self.assertIn(expected[1], rendered_srt)
                    self.assertIn(expected[2], rendered_srt)
                    samples = array("h", ffmpeg("-ss", 0.5, "-i", output, "-t", 1, "-vn", "-ac", 1,
                                                "-ar", 16000, "-f", "s16le", "-"))
                    frequency = sum(a < 0 <= b for a, b in zip(samples, samples[1:]))
                    self.assertAlmostEqual(frequency, 440, delta=3)
            self.assertAlmostEqual(float(probe(source)["format"]["duration"]), 4.2, delta=0.01)

    def test_silent_portrait_video_preserves_dimensions_and_duration(self):
        with TemporaryDirectory() as directory:
            source, output = Path(directory) / "silent.mp4", Path(directory) / "output.mp4"
            ffmpeg("-f", "lavfi", "-i", "testsrc2=s=90x160:r=24:d=2", "-c:v", "libx264", source)
            retime_video(source, output, 1.4)
            media = probe(output)
            self.assertEqual(len(media["streams"]), 1)
            self.assertEqual((media["streams"][0]["width"], media["streams"][0]["height"]), (90, 160))
            self.assertAlmostEqual(float(media["format"]["duration"]), 2 / 1.4, delta=0.06)

    def test_srt_scales_hours_and_line_timings_only(self):
        srt = ("1\r\n00:00:01,400 --> 00:00:02,800 X1:000 X2:100\r\nOlá, 14:00\r\n\r\n"
               "2\r\n01:10:00,000 --> 01:10:01,400\r\n東京\r\n")
        self.assertEqual(retime_srt(srt, 1.4), srt.replace("00:00:01,400 --> 00:00:02,800", "00:00:01,000 --> 00:00:02,000")
                         .replace("01:10:00,000 --> 01:10:01,400", "00:50:00,000 --> 00:50:01,000"))

    def test_owner_storage_route_publishes_captions_first_and_rejects_external_urls(self):
        base = "https://project.lovable.cloud/storage/v1/object/"
        payload = {"source_url": base + "sign/film-media/source.mp4?token=private",
                   "output_url": base + "upload/sign/film-media/speed.mp4?token=private",
                   "subtitle_url": base + "sign/film-media/subtitles.srt?token=private",
                   "subtitle_output_url": base + "upload/sign/film-media/speed.srt?token=private", "rate": 1.4}
        with patch("video_speed._download", side_effect=lambda url, path, limit: path.write_text("")) as fetch, \
                patch("video_speed.retime_video"), patch("video_speed._upload") as upload:
            self.assertEqual(export_video_speed(payload), {"saved": True})
            self.assertEqual([call.args[0] for call in upload.call_args_list],
                             [payload["subtitle_output_url"], payload["output_url"]])
            for invalid in ({"output_url": "https://elsewhere.test/file"}, {"public_source": True},
                            {"source_url": "https://project.lovable.cloud.evil.test/file"}, {"rate": True}):
                self.assertIn("error", export_video_speed({**payload, **invalid}))
            self.assertEqual(fetch.call_count, 2)


if __name__ == "__main__":
    unittest.main()
