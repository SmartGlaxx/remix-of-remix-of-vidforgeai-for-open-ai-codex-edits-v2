"""Retime saved videos using the final mixed soundtrack and owner-scoped storage grants."""
from fractions import Fraction
import json
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
from urllib.parse import urlsplit

import requests

MAX_VIDEO_BYTES = 2 * 1024**3
MAX_SUBTITLE_BYTES = 4 * 1024**2
STORAGE_PREFIX = "/storage/v1/object/"
SRT_TIMING = re.compile(
    r"^(\d{2,}:\d{2}:\d{2},\d{3})[ \t]+-->[ \t]+(\d{2,}:\d{2}:\d{2},\d{3})([^\r\n]*)",
    re.MULTILINE,
)


class SpeedExportError(Exception):
    pass


def _check_url(value, operation):
    parsed = urlsplit(value)
    host = parsed.hostname or ""
    configured = urlsplit(os.environ.get("BUCKET_PUBLIC_BASE_URL", "")).hostname
    if parsed.scheme != "https" or parsed.username or parsed.password or parsed.port not in (None, 443):
        raise SpeedExportError("Expected a saved video storage URL.")
    if host.endswith((".supabase.co", ".lovable.cloud")):
        route = {
            "signed": "sign/film-media/",
            "upload": "upload/sign/film-media/",
            "source": "sign/film-media/",
            "public": "public/videos/",
        }[operation]
        if parsed.path.startswith(STORAGE_PREFIX + route) and (operation != "public" or not parsed.query):
            return
    if operation == "public" and not parsed.query and (
        (configured and host == configured)
        or host.endswith((".r2.dev", ".s3.filebase.com"))
        or (host == "ipfs.filebase.io" and parsed.path.startswith("/ipfs/"))
    ):
        return
    raise SpeedExportError("The saved video is on an unsupported storage host.")


def _run(cmd, timeout, message):
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, check=False)
    if result.returncode:
        raise SpeedExportError(message)
    return result.stdout


def _seconds(value, default=0):
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return default
    return number if math.isfinite(number) else default


def retime_video(source, target, rate):
    local_video = ["-protocol_whitelist", "file", "-format_whitelist", "mov,matroska,webm"]
    info = json.loads(_run([
        "ffprobe", "-v", "error", *local_video, "-show_streams", "-show_format", "-of", "json", str(source),
    ], 30, "The saved video could not be read."))
    streams = info["streams"]
    video = next((stream for stream in streams if stream["codec_type"] == "video"
                  and not stream.get("disposition", {}).get("attached_pic")), None)
    seconds = _seconds(info["format"].get("duration"))
    if not video or seconds <= 0:
        raise SpeedExportError("The saved file has no playable video.")
    try:
        fps = Fraction(video.get("avg_frame_rate", "0/1")).limit_denominator(1001)
    except (ZeroDivisionError, ValueError):
        fps = Fraction(0)
    if not 1 <= fps <= 120:
        fps = Fraction(30)
    end = seconds / rate
    origin = _seconds(info["format"].get("start_time"))
    audio = [stream for stream in streams if stream["codec_type"] == "audio"]
    text = [stream for stream in streams if stream["codec_type"] == "subtitle"
            and stream["codec_name"] in ("mov_text", "subrip", "webvtt", "ass", "ssa", "text")]
    ffmpeg = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y"]
    cmd = [*ffmpeg, *local_video, "-i", str(source)]
    for index, stream in enumerate(text):
        # FFmpeg input timestamp scaling changes subtitle starts but can leave cue durations
        # at their original speed. Retime both boundaries before muxing them back into the MP4.
        caption = Path(target).with_suffix(f".{index}.srt")
        raw = _run([*ffmpeg, *local_video, "-i", str(source), "-map", f"0:{stream['index']}",
                    "-f", "srt", "-"], 120, "The embedded captions could not be read.")
        caption.write_text(retime_srt(raw, rate), encoding="utf-8")
        cmd += ["-f", "srt", "-i", str(caption)]
    cmd += ["-map", f"0:{video['index']}"]
    # Resample on the source frame clock after retiming. Hold the last frame through the
    # last scaled frame interval so fast or slow exports cannot end ahead of their audio.
    video_offset = max(0, _seconds(video.get("start_time"), origin) - origin) / rate
    cmd += ["-vf", f"settb=AVTB,setpts=(PTS-STARTPTS)/{rate}+{video_offset:.9f}/TB,"
            f"tpad=stop_mode=clone:stop_duration={2 / float(fps):.9f},fps={fps}:start_time=0",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p"]
    for index, stream in enumerate(audio):
        offset = max(0, _seconds(stream.get("start_time"), origin) - origin) / rate
        cmd += ["-map", f"0:{stream['index']}", f"-filter:a:{index}",
                f"atempo={rate},asetpts=N/SR/TB+{offset:.9f}/TB,apad"]
    if audio:
        cmd += ["-c:a", "aac", "-b:a", "192k"]
    for index, stream in enumerate(text):
        cmd += ["-map", f"{index + 1}:s:0"]
        for name in ("language", "title"):
            if stream.get("tags", {}).get(name):
                cmd += [f"-metadata:s:s:{index}", f"{name}={stream['tags'][name]}"]
    if text:
        cmd += ["-c:s", "mov_text"]
    cmd += ["-t", f"{end:.9f}", "-movflags", "+faststart", str(target)]
    _run(cmd, 3300, "The saved video could not be exported at this speed.")


def retime_srt(text, rate):
    def scale(value):
        hour, minute, tail = value.split(":")
        second, fraction = tail.split(",")
        milliseconds = ((int(hour) * 60 + int(minute)) * 60 + int(second)) * 1000 + int(fraction)
        total_seconds, ms = divmod(round(milliseconds / rate), 1000)
        minutes, seconds = divmod(total_seconds, 60)
        hours, minutes = divmod(minutes, 60)
        return f"{hours:02d}:{minutes:02d}:{seconds:02d},{ms:03d}"

    return SRT_TIMING.sub(lambda match: f"{scale(match[1])} --> {scale(match[2])}{match[3]}", text)


def _download(url, destination, limit):
    with requests.get(url, stream=True, timeout=(15, 120), allow_redirects=False) as response:
        if response.status_code != 200:
            raise SpeedExportError("Could not read the saved video files.")
        size = 0
        with destination.open("wb") as file:
            for chunk in response.iter_content(chunk_size=1024 * 1024):
                size += len(chunk)
                if size > limit:
                    raise SpeedExportError("The saved video or subtitle file is too large for speed export.")
                file.write(chunk)


def _upload(url, path, content_type):
    with path.open("rb") as file:
        response = requests.put(url, headers={"Content-Type": content_type, "x-upsert": "true"},
                                data=file, timeout=(15, 600), allow_redirects=False)
        if not 200 <= response.status_code < 300:
            raise SpeedExportError("The speed export finished but could not be saved to storage.")


def export_video_speed(params):
    # The edge function resolves owner records and sends only signed, job-specific storage URLs.
    # Keep request and FFmpeg errors from printing these private grants.
    try:
        rate = params.get("rate")
        if type(rate) not in (int, float) or not 0.65 <= rate <= 1.5 or rate == 1:
            raise SpeedExportError("Choose a speed between 0.65× and 1.5×.")
        start, output = params["source_url"], params["output_url"]
        subtitle, subtitle_output = params.get("subtitle_url"), params.get("subtitle_output_url")
        _check_url(start, "public" if params.get("public_source") is True else "source")
        _check_url(output, "upload")
        if subtitle or subtitle_output:
            _check_url(subtitle, "signed")
            _check_url(subtitle_output, "upload")
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            source_video, target = work / "source.mp4", work / "output.mp4"
            _download(start, source_video, MAX_VIDEO_BYTES)
            retime_video(source_video, target, rate)
            if subtitle:
                original, retimed = work / "source.srt", work / "output.srt"
                _download(subtitle, original, MAX_SUBTITLE_BYTES)
                retimed.write_text(retime_srt(original.read_text(encoding="utf-8-sig"), rate), encoding="utf-8")
                _upload(subtitle_output, retimed, "text/plain; charset=utf-8")
            # The MP4 is the completion marker. Publish it only after the subtitles are ready.
            _upload(output, target, "video/mp4")
        return {"saved": True}
    except SpeedExportError as error:
        return {"error": str(error)}
    except (requests.RequestException, OSError, KeyError, TypeError, ValueError, subprocess.TimeoutExpired):
        return {"error": "Could not process the saved video files."}
