"""
VoxAI / Workflow API Gateway
"""

import base64
import os
import tempfile
import time
import traceback
import uuid
from urllib.parse import quote, urlparse

import boto3
import requests
import runpod
from botocore.config import Config

# endpoint ids
ENDPOINTS = {
    "zimage": os.environ.get("ZIMAGE_ENDPOINT_ID", "a6cjdpnprs4r1c"),
    "ltxv": os.environ.get("LTXV_ENDPOINT_ID", "pplcnagwfpyjgo"),
    "stable_audio": os.environ.get("STABLE_AUDIO_ENDPOINT_ID", "0kfc7l9nht1yr8"),
    "hallo2": os.environ.get("HALLO2_ENDPOINT_ID", "sbzo98l4kq8x5x"),
}

RUNPOD_API_KEY = os.environ.get("RUNPOD_API_KEY", "")
RUNPOD_BASE = "https://api.runpod.ai/v2"

# S3-compatible object storage
S3_ENDPOINT = os.environ.get("BUCKET_ENDPOINT_URL")
S3_ACCESS_KEY = os.environ.get("BUCKET_ACCESS_KEY_ID")
S3_SECRET_KEY = os.environ.get("BUCKET_SECRET_ACCESS_KEY")
S3_BUCKET = os.environ.get("BUCKET_NAME")
BUCKET_PUBLIC_BASE_URL = os.environ.get("BUCKET_PUBLIC_BASE_URL", "").strip().rstrip("/")


def get_s3_client():
    return boto3.client(
        "s3",
        endpoint_url=S3_ENDPOINT,
        aws_access_key_id=S3_ACCESS_KEY,
        aws_secret_access_key=S3_SECRET_KEY,
        config=Config(signature_version="s3v4"),
        region_name="us-east-1",
    )


def upload_base64_to_storage(b64_data, prefix, ext):
    raw = base64.b64decode(b64_data)

    key = f"{prefix}/{uuid.uuid4().hex}.{ext}"
    tmp = os.path.join(tempfile.gettempdir(), f"{uuid.uuid4().hex}.{ext}")
    with open(tmp, "wb") as f:
        f.write(raw)

    try:
        return _upload_with_retry(tmp, key)
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)


def _public_storage_url(s3, key, legacy_fallback=""):
    if BUCKET_PUBLIC_BASE_URL:
        return f"{BUCKET_PUBLIC_BASE_URL}/{quote(key, safe='/')}"
    head = s3.head_object(Bucket=S3_BUCKET, Key=key)
    metadata = head.get("Metadata", {})
    cid = metadata.get("Cid") or metadata.get("cid")
    return f"https://ipfs.filebase.io/ipfs/{cid}" if cid else legacy_fallback


def _upload_with_retry(local_path, key):
    """Upload with retries on transient storage failures; returns public url."""
    last_error = None
    for attempt, delay in enumerate((0, 2, 5, 12)):
        if delay:
            time.sleep(delay)
        try:
            s3 = get_s3_client()
            s3.upload_file(local_path, S3_BUCKET, key)
            return _public_storage_url(s3, key, f"https://{S3_BUCKET}.s3.filebase.com/{key}")
        except Exception as exc:  # noqa: BLE001 - retry any storage failure
            last_error = exc
            print(f"upload attempt {attempt + 1}/4 failed for {key}: {exc}", flush=True)
    raise last_error


def call_endpoint_async(endpoint_key, payload):
    endpoint_id = ENDPOINTS[endpoint_key]
    url = f"{RUNPOD_BASE}/{endpoint_id}/run"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {RUNPOD_API_KEY}",
    }
    resp = requests.post(url, json={"input": payload}, headers=headers, timeout=30)
    resp.raise_for_status()
    return resp.json()["id"]


def poll_job(endpoint_key, job_id, timeout=600):
    endpoint_id = ENDPOINTS[endpoint_key]
    url = f"{RUNPOD_BASE}/{endpoint_id}/status/{job_id}"
    headers = {"Authorization": f"Bearer {RUNPOD_API_KEY}"}

    start = time.time()
    while time.time() - start < timeout:
        resp = requests.get(url, headers=headers, timeout=30)
        data = resp.json()
        status = data.get("status")

        if status == "COMPLETED":
            return data.get("output", data)
        elif status == "FAILED":
            raise RuntimeError(f"Job failed: {data.get('error', 'unknown')}")

        time.sleep(3)

    raise TimeoutError(f"Job {job_id} timed out after {timeout}s")


# voxai standalone endpoints

def voxai_generate_image(params):
    prompt = params.get("prompt")
    if not prompt:
        return {"error": "prompt is required"}

    job_id = call_endpoint_async("zimage", params)
    result = poll_job("zimage", job_id, timeout=300)
    image_data = result.get("image", result)

    return {
        "status": "success",
        "output": {
            "url": image_data.get("ipfs_url", image_data.get("url", "")),
            "prompt": params.get("prompt"),
        },
    }


def voxai_generate_video(params):
    prompt = params.get("prompt")
    if not prompt:
        return {"error": "prompt is required"}

    job_id = call_endpoint_async("ltxv", params)
    result = poll_job("ltxv", job_id, timeout=900)

    output = result.get("output", result) if isinstance(result, dict) else result
    return {"status": "success", "output": output}


def voxai_generate_audio(params):
    prompt = params.get("prompt")
    if not prompt:
        return {"error": "prompt is required"}

    job_id = call_endpoint_async("stable_audio", params)
    result = poll_job("stable_audio", job_id, timeout=900)

    output = result.get("output", result) if isinstance(result, dict) else result
    return {"status": "success", "output": output}


def voxai_generate_tts(_params):
    return {"error": "Speech routes are retired. Generate narration with PyAI. The Kokoro endpoint is paused."}


def voxai_lip_sync(params):
    if not params.get("image_url") or not params.get("audio_url"):
        return {"error": "image_url and audio_url are required"}

    job_id = call_endpoint_async("hallo2", params)

    # lip sync is long running, return job id for polling
    return {
        "status": "success",
        "output": {
            "job_id": job_id,
            "endpoint_id": ENDPOINTS["hallo2"],
            "poll_url": f"{RUNPOD_BASE}/{ENDPOINTS['hallo2']}/status/{job_id}",
            "message": "Lip-sync job submitted. Poll the poll_url for results.",
        },
    }


# workflow endpoints

def workflow_full_video(params):
    text = params.get("text", params.get("script", ""))
    if not text:
        return {"error": "text or script is required"}

    results = {}

    # generate voice
    voice_params = {
        "text": text,
        "voice": params.get("voice", "af_heart"),
        "speed": params.get("speed", 1.0),
    }
    tts_result = voxai_generate_tts(voice_params)
    if tts_result.get("status") != "success":
        return {"error": f"TTS failed: {tts_result.get('error', 'unknown')}"}
    results["voice"] = tts_result["output"]
    voice_url = tts_result["output"]["url"]

    # use provided image or generate new one
    image_url = params.get("image_url")
    if image_url:
        results["image"] = {"url": image_url, "source": "provided"}
    else:
        image_prompt = params.get("image_prompt", f"Cinematic portrait for: {text[:100]}")
        image_result = voxai_generate_image({"prompt": image_prompt})
        if image_result.get("status") != "success":
            return {"error": f"Image generation failed: {image_result.get('error', 'unknown')}"}
        results["image"] = image_result["output"]
        image_url = image_result["output"]["url"]

    # generate music (async, runs in parallel with video)
    music_prompt = params.get("music_prompt", "Cinematic ambient background music, soft and atmospheric")
    music_params = {
        "prompt": music_prompt,
        "duration": params.get("music_duration", 15.0),
        "num_inference_steps": params.get("music_steps", 100),
    }
    audio_job = call_endpoint_async("stable_audio", music_params)

    # generate video (runs while music generates)
    video_params = {
        "prompt": params.get("video_prompt", f"Cinematic scene: {text[:100]}"),
        "negative_prompt": "text, words, letters, subtitles, captions, watermark, logo, title, typography, writing, numbers, gibberish text, worst quality, blurry, distorted",
        "image_url": image_url,
        "height": params.get("height", 480),
        "width": params.get("width", 832),
        "num_frames": params.get("num_frames", 361),
        "num_inference_steps": params.get("video_steps", 8),
        "fps": params.get("fps", 24),
        "seed": params.get("seed"),
    }
    video_job = call_endpoint_async("ltxv", video_params)

    # wait for music and video
    music_result = poll_job("stable_audio", audio_job, timeout=900)
    music_output = music_result.get("output", music_result) if isinstance(music_result, dict) else music_result
    results["music"] = music_output

    video_result = poll_job("ltxv", video_job, timeout=900)
    video_output = video_result.get("output", video_result) if isinstance(video_result, dict) else video_result
    results["video"] = video_output

    # lip sync only if image has a face, otherwise skip
    skip_lipsync = params.get("skip_lipsync", False)
    if not skip_lipsync and voice_url and image_url:
        try:
            lipsync_params = {
                "image_url": image_url,
                "audio_url": voice_url,
                "pose_weight": params.get("pose_weight", 1.0),
                "face_weight": params.get("face_weight", 1.0),
                "lip_weight": params.get("lip_weight", 1.0),
            }
            lipsync_job = call_endpoint_async("hallo2", lipsync_params)
            results["lip_sync"] = {
                "job_id": lipsync_job,
                "poll_url": f"{RUNPOD_BASE}/{ENDPOINTS['hallo2']}/status/{lipsync_job}",
                "message": "Lip-sync job submitted. Poll the poll_url for results. Will fail gracefully if no face detected.",
            }
        except Exception as e:
            results["lip_sync"] = {"skipped": True, "reason": str(e)}
    else:
        results["lip_sync"] = {"skipped": True, "reason": "lip sync disabled or missing inputs"}

    return {
        "status": "success",
        "output": results,
    }


# storage

def storage_list(params):
    s3 = get_s3_client()
    prefix = params.get("prefix", "")
    max_keys = min(int(params.get("limit", 100)), 1000)

    resp = s3.list_objects_v2(Bucket=S3_BUCKET, Prefix=prefix, MaxKeys=max_keys)
    files = []
    for obj in resp.get("Contents", []):
        try:
            url = _public_storage_url(s3, obj["Key"])
        except Exception:
            url = ""

        files.append({
            "key": obj["Key"],
            "size": obj["Size"],
            "url": url,
            "last_modified": obj["LastModified"].isoformat(),
        })

    return {"status": "success", "files": files, "count": len(files)}


def storage_delete(params):
    key = params.get("key")
    if not key:
        return {"error": "key is required"}

    s3 = get_s3_client()
    s3.delete_object(Bucket=S3_BUCKET, Key=key)
    return {"status": "success", "deleted": key}


def storage_cleanup(params):
    s3 = get_s3_client()
    prefix = params.get("prefix", "")
    max_age_hours = int(params.get("max_age_hours", 24))

    resp = s3.list_objects_v2(Bucket=S3_BUCKET, Prefix=prefix, MaxKeys=1000)
    deleted = []
    cutoff = time.time() - (max_age_hours * 3600)

    for obj in resp.get("Contents", []):
        if obj["LastModified"].timestamp() < cutoff:
            s3.delete_object(Bucket=S3_BUCKET, Key=obj["Key"])
            deleted.append(obj["Key"])

    return {"status": "success", "deleted_count": len(deleted), "deleted": deleted}


def workflow_stitch(params):
    video_url = params.get("video_url")
    voice_url = params.get("voice_url")
    music_url = params.get("music_url")
    music_volume = float(params.get("music_volume", 0.3))

    if not video_url:
        return {"error": "video_url is required"}

    import subprocess

    work_dir = os.path.join(tempfile.gettempdir(), uuid.uuid4().hex)
    os.makedirs(work_dir, exist_ok=True)

    try:
        # download input files
        video_path = os.path.join(work_dir, "video.mp4")
        r = requests.get(video_url, timeout=120)
        r.raise_for_status()
        with open(video_path, "wb") as f:
            f.write(r.content)

        inputs = ["-i", video_path]
        filter_parts = []
        audio_count = 0

        if voice_url:
            voice_path = os.path.join(work_dir, "voice.mp3")
            r = requests.get(voice_url, timeout=120)
            r.raise_for_status()
            with open(voice_path, "wb") as f:
                f.write(r.content)
            inputs += ["-i", voice_path]
            audio_count += 1
            filter_parts.append(f"[{audio_count}:a]volume=1.0[voice]")

        if music_url:
            music_path = os.path.join(work_dir, "music.mp3")
            r = requests.get(music_url, timeout=120)
            r.raise_for_status()
            with open(music_path, "wb") as f:
                f.write(r.content)
            inputs += ["-i", music_path]
            audio_count += 1
            filter_parts.append(f"[{audio_count}:a]volume={music_volume}[music]")

        output_path = os.path.join(work_dir, "output.mp4")

        if voice_url and music_url:
            filter_str = f"[1:a]volume=1.0[voice];[2:a]volume={music_volume}[music];[voice][music]amix=inputs=2:duration=longest[out]"
            cmd = ["ffmpeg", "-y"] + inputs + ["-filter_complex", filter_str, "-map", "0:v", "-map", "[out]", "-c:v", "copy", "-c:a", "aac", "-shortest", output_path]
        elif voice_url:
            cmd = ["ffmpeg", "-y"] + inputs + ["-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-shortest", output_path]
        elif music_url:
            cmd = ["ffmpeg", "-y"] + inputs + ["-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-shortest", output_path]
        else:
            import shutil
            shutil.copy(video_path, output_path)
            cmd = None

        if cmd:
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            if result.returncode != 0:
                return {"error": f"ffmpeg failed: {result.stderr[-500:]}"}

        # Upload the finished MP4 with the shared storage retry policy.
        key = f"stitched/{uuid.uuid4().hex}.mp4"
        final_url = _upload_with_retry(output_path, key)

        file_size = os.path.getsize(output_path)

        return {
            "status": "success",
            "output": {
                "url": final_url,
                "format": "mp4",
                "size_bytes": file_size,
            },
        }
    finally:
        import shutil
        shutil.rmtree(work_dir, ignore_errors=True)


def job_status(params):
    endpoint_id = params.get("endpoint_id")
    job_id = params.get("job_id")
    if not endpoint_id or not job_id:
        return {"error": "endpoint_id and job_id are required"}

    url = f"{RUNPOD_BASE}/{endpoint_id}/status/{job_id}"
    headers = {"Authorization": f"Bearer {RUNPOD_API_KEY}"}
    resp = requests.get(url, headers=headers, timeout=30)
    return resp.json()


# ---------------------------------------------------------------------------
# Capscify Phase 1: single-shot image-to-video bridge
# ---------------------------------------------------------------------------

def upload_file_to_storage(local_path, prefix):
    """Upload a local file, keeping the same object key on each retry."""
    ext = os.path.splitext(local_path)[1].lstrip(".") or "bin"
    key = f"{prefix}/{uuid.uuid4().hex}.{ext}"
    return _upload_with_retry(local_path, key)


def extract_last_frame(video_url, work_dir, output_format="jpg"):
    """Download an mp4 and extract its last frame. Returns local path."""
    import subprocess

    video_path = os.path.join(work_dir, "clip.mp4")
    r = requests.get(video_url, timeout=180)
    r.raise_for_status()
    if len(r.content) > 500 * 1024 * 1024:
        raise ValueError("Video too large (max 500MB)")
    with open(video_path, "wb") as f:
        f.write(r.content)

    frame_path = os.path.join(work_dir, "last_frame." + ("png" if output_format == "png" else "jpg"))
    cmd = [
        "ffmpeg", "-y",
        "-sseof", "-0.4", "-i", video_path,
        "-vf", "reverse",
        "-vframes", "1",
        *([] if output_format == "png" else ["-q:v", "3"]),
        frame_path,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if proc.returncode != 0 or not os.path.exists(frame_path):
        raise RuntimeError(f"ffmpeg last-frame extraction failed: {proc.stderr[-500:]}")
    return frame_path


def capscify_extract_frame(params):
    """Non-generation utility: return the saved video's actual final decoded frame."""
    video_url = params.get("video_url", "")
    parsed = urlparse(video_url)
    host = parsed.hostname or ""
    public_host = urlparse(BUCKET_PUBLIC_BASE_URL).hostname if BUCKET_PUBLIC_BASE_URL else None
    allowed = (host.endswith(".supabase.co") or host == "replicate.delivery"
               or host.endswith(".replicate.delivery") or host == "ipfs.filebase.io"
               or host.endswith(".s3.filebase.com") or host.endswith(".r2.dev")
               or (public_host is not None and host == public_host))
    if parsed.scheme != "https" or not allowed or parsed.username or parsed.password:
        raise ValueError("Expected a saved HTTPS video URL")
    with tempfile.TemporaryDirectory() as work_dir:
        frame_path = (extract_last_frame(video_url, work_dir, "png")
                      if params.get("output_format") == "png" else extract_last_frame(video_url, work_dir))
        return {"last_frame_url": upload_file_to_storage(frame_path, "capscify/frames")}


def capscify_generate_video(params):
    """
    Phase 1 contract:
      input:  { image_url, prompt, negative_prompt, duration_seconds (2-30),
                seed, [width, height, fps, num_inference_steps] }
      output: { video_url, last_frame_url, duration_seconds, num_frames,
                fps, resolution, seed, ltxv_job_id }

    Async model: this worker submits to the ltxv endpoint and polls it
    internally (up to ~20 min). Lovable submits via RunPod /run and polls
    THIS job with RunPod's native /status/{job_id} endpoint.
    """
    prompt = params.get("prompt")
    if not prompt:
        return {"error": "prompt is required"}

    image_url = params.get("image_url")
    negative_prompt = params.get(
        "negative_prompt",
        "worst quality, inconsistent motion, blurry, jittery, distorted, text, watermark, logo",
    )
    try:
        duration_seconds = float(params.get("duration_seconds", 10))
    except (TypeError, ValueError):
        return {"error": "duration_seconds must be a number"}
    duration_seconds = max(2.0, min(duration_seconds, 30.0))

    seed = params.get("seed")
    fps = int(params.get("fps", 24))
    width = int(params.get("width", 832))
    height = int(params.get("height", 480))

    # LTX-Video requires num_frames = 8n + 1
    num_frames = int(round(duration_seconds * fps))
    num_frames = ((num_frames - 1) // 8) * 8 + 1
    num_frames = max(9, num_frames)

    ltx_params = {
        "prompt": prompt,
        "negative_prompt": negative_prompt,
        "height": height,
        "width": width,
        "num_frames": num_frames,
        "num_inference_steps": int(params.get("num_inference_steps", 8)),
        "fps": fps,
        "seed": seed,
    }
    if image_url:
        ltx_params["image_url"] = image_url

    job_id = call_endpoint_async("ltxv", ltx_params)
    result = poll_job("ltxv", job_id, timeout=1200)
    output = result.get("output", result) if isinstance(result, dict) else {}
    video_url = output.get("url") if isinstance(output, dict) else None
    if not video_url:
        return {"error": "ltxv job completed without a video url", "ltxv_result": result}

    work_dir = os.path.join(tempfile.gettempdir(), uuid.uuid4().hex)
    os.makedirs(work_dir, exist_ok=True)
    try:
        frame_path = extract_last_frame(video_url, work_dir)
        last_frame_url = upload_file_to_storage(frame_path, "capscify/frames")
    finally:
        import shutil
        shutil.rmtree(work_dir, ignore_errors=True)

    return {
        "status": "success",
        "output": {
            "video_url": video_url,
            "last_frame_url": last_frame_url,
            "duration_seconds": round(num_frames / fps, 2),
            "num_frames": num_frames,
            "fps": fps,
            "resolution": f"{width}x{height}",
            "seed": seed,
            "ltxv_job_id": job_id,
        },
    }


# ---------------------------------------------------------------------------
# Capscify Phase 2: FFmpeg stitch & audio sync worker
# ---------------------------------------------------------------------------

def _ffprobe_duration(path):
    import subprocess
    cmd = ["ffprobe", "-v", "error", "-show_entries", "format=duration",
           "-of", "default=noprint_wrappers=1:nokey=1", path]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    try:
        return float(proc.stdout.strip())
    except (TypeError, ValueError, AttributeError):
        return 0.0


def _decoded_narration_duration(path):
    import re
    import subprocess
    # Count decoded samples without MP3 encoder delay or container padding.
    cmd = ["ffmpeg", "-v", "error", "-nostats", "-progress", "pipe:1", "-i", path,
           "-map", "0:a:0", "-af", "asetpts=N/SR/TB", "-f", "null", "-"]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
    times = re.findall(r"^out_time_us=(\d+)$", proc.stdout, re.MULTILINE)
    if proc.returncode != 0 or not times or int(times[-1]) <= 0:
        raise ValueError("Could not measure the decoded chapter narration")
    return int(times[-1]) / 1_000_000


def _clip_has_audio(path):
    import subprocess
    cmd = ["ffprobe", "-v", "error", "-select_streams", "a",
           "-show_entries", "stream=codec_type",
           "-of", "csv=p=0", path]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    return "audio" in proc.stdout


def _srt_timestamp(seconds):
    ms = int(round(float(seconds) * 1000))
    h, rem = divmod(ms, 3600000)
    m, rem = divmod(rem, 60000)
    s, ms = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def _build_srt(segments):
    lines = []
    idx = 1
    for seg in segments:
        text = str(seg.get("text", "")).strip()
        if not text:
            continue
        start = float(seg.get("start", 0))
        end = float(seg.get("end", start + 2))
        lines.append(f"{idx}\n{_srt_timestamp(start)} --> {_srt_timestamp(end)}\n{text}\n")
        idx += 1
    return "\n".join(lines)


def _vtt_to_srt(text):
    lines = text.splitlines()
    while lines and (lines[0].strip() == "" or lines[0].startswith("WEBVTT")):
        lines.pop(0)
    return "\n".join(l.replace(".", ",") if "-->" in l else l for l in lines)


def narrated_frame_counts(voice_path, clips):
    """Use the saved Mixed timeline; legacy drafts keep pause-snapped word weights."""
    import re
    import subprocess
    explicit = ["narration_frames" in c for c in clips]
    duration = (_decoded_narration_duration(voice_path) if any(explicit)
                else _ffprobe_duration(voice_path))
    frames = round(duration * 24)
    if frames < len(clips):
        raise ValueError("Chapter narration is too short for its shots")
    if any(explicit):
        if not all(explicit):
            raise ValueError("Every shot must use the same saved narration timeline")
        counts = [c.get("narration_frames") for c in clips]
        if any(isinstance(count, bool) or not isinstance(count, int) or count < 1 for count in counts):
            raise ValueError("Saved narration frames must be positive integers")
        planned_frames = sum(counts)
        difference = frames - planned_frames
        if difference:
            detail = (f"Saved narration timeline has {planned_frames} planned frames; "
                      f"chapter audio has {frames} measured frames")
            if abs(difference) > 2:
                raise ValueError(f"{detail}; only a one- or two-frame difference can be absorbed")
            # Never retime an animated shot. Only the final still can absorb
            # codec/rounding drift while preserving the saved animation plan.
            if not clips[-1].get("still_motion") or counts[-1] + difference < 1:
                raise ValueError(f"{detail}; a positive final still is required to absorb it")
            counts[-1] += difference
        return counts
    scan = subprocess.run(["ffmpeg", "-i", voice_path, "-af",
                           "silencedetect=n=-38dB:d=0.18", "-f", "null", "-"],
                          capture_output=True, text=True, timeout=180, check=True)
    pauses = [round(float(x) * 24) for x in re.findall(r"silence_end: ([0-9.]+)", scan.stderr)]
    weights = [max(1, int(c.get("words", 1))) for c in clips]
    total = sum(weights)
    edges = [0]
    spoken = 0
    for i, weight in enumerate(weights[:-1]):
        spoken += weight
        target = round(frames * spoken / total)
        low, high = edges[-1] + 1, frames - (len(clips) - i - 1)
        choices = [p for p in pauses if low <= p <= high and abs(p - target) <= 18]
        boundary = min(choices, key=lambda p: abs(p-target)) if choices else target
        edges.append(min(high, max(low, boundary)))
    edges.append(frames)
    return [b - a for a, b in zip(edges, edges[1:])]


def illustrated_filter(width, height, frames, motion):
    # Upscale before zoompan to avoid visible subpixel stepping.
    progress = f"on/{max(frames - 1, 1)}"
    zoom = {"hold": "1", "push": f"1+0.12*{progress}", "pan": "1.12"}[motion]
    x = f"(iw-iw/zoom)*{progress}" if motion == "pan" else "(iw-iw/zoom)/2"
    return (f"scale={width * 3}:{height * 3}:force_original_aspect_ratio=increase,"
            f"crop={width * 3}:{height * 3},setsar=1,"
            f"zoompan=z='{zoom}':x='{x}':y='(ih-ih/zoom)/2':d={frames}:s={width}x{height}:fps=24")


def apply_stitch_watermark(source, target, folder, width, height, config):
    import base64
    import subprocess

    if not config or config.get("enabled") is not True:
        return source

    margin = round(width * 0.025)
    position = config.get("position", "bottom_right")
    right = position.endswith("right")
    bottom = position.startswith("bottom")
    opacity = max(0.1, min(1, float(config.get("opacity", 0.7))))
    scale = max(0.05, min(0.25, float(config.get("scale", 0.2))))
    args = ["ffmpeg", "-loglevel", "error", "-y", "-i", source]
    if config.get("type") == "custom_logo" and config.get("logo_png"):
        logo = base64.b64decode(config["logo_png"], validate=True)
        if len(logo) > 512 * 1024 or not logo.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Invalid watermark logo")
        logo_path = os.path.join(folder, "brand.png")
        with open(logo_path, "wb") as file:
            file.write(logo)
        x, y = (f"W-w-{margin}" if right else margin, f"H-h-{margin}" if bottom else margin)
        graph = (f"[1:v]scale={round(width * scale)}:{round(height * .25)}:force_original_aspect_ratio=decrease,"
                 f"format=rgba,colorchannelmixer=aa={opacity}[logo];[0:v][logo]overlay={x}:{y}:format=auto[v]")
        args += ["-i", logo_path, "-filter_complex_threads", "1", "-filter_complex", graph, "-map", "[v]"]
    else:
        text = config.get("text") if config.get("type") == "custom_text" else "Made with VidForge AI"
        with open(os.path.join(folder, "brand.txt"), "w", encoding="utf-8") as file:
            file.write(text)
        size = round(width * scale / max(4, len(text) * .58))
        x, y = (f"w-tw-{margin}" if right else margin, f"h-th-{margin}" if bottom else margin)
        graph = ("drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:textfile=brand.txt:"
                 f"expansion=none:fontsize={size}:fontcolor=white@{opacity}:box=1:"
                 f"boxcolor=black@{opacity * .45}:boxborderw={round(width * .004)}:x={x}:y={y}")
        args += ["-vf", graph, "-map", "0:v:0"]
    result = subprocess.run(args + ["-map", "0:a?", "-map", "0:s?", "-c:v", "libx264",
                            "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                            "-c:a", "copy", "-c:s", "copy", "-movflags", "+faststart", target],
                            capture_output=True, text=True, cwd=folder, timeout=1800)
    if result.returncode:
        raise RuntimeError(f"Watermark render failed: {result.stderr[-400:]}")
    return target


def stitch_cadence_filter(video_filter, animation_type, width, height, seed):
    """Keep the 24 fps timeline and cover it with a held pose at each original timestamp."""
    if animation_type not in ("frame-by-frame", "stop-motion"):
        return video_filter
    hold = 2 if animation_type == "frame-by-frame" else 3
    poses = f"select='not(mod(n,{hold}))'"
    if animation_type == "stop-motion":
        # Keep shifts on even pixels for subsampled video. A 4 px overscan fills
        # the edges. Crop coordinates update only on a new pose.
        x = f"2*mod(floor(abs(sin(n+{seed}+1))*997),3)"
        y = f"2*mod(floor(abs(cos(n+{seed}+1))*991),3)"
        poses += f",scale={width+4}:{height+4},crop={width}:{height}:'{x}':'{y}'"
    # The base stream owns the timing, including a partial hold at the end of
    # a clip. The overlay repeats a pose until the next one is due.
    return (f"{video_filter},split[clock][poses];[poses]{poses}[held];"
            "[clock][held]overlay=eof_action=repeat")


def capscify_stitch_final(params):
    """
    Phase 2 contract:
      input:  { video_clips: [{url, shot_index}],
                voiceover_url?, soundtrack_url?, subtitles?, animation_type?,
                resolution? ("1280x720"), music_volume? (0-1),
                ducking? (default true),
                preserve_clip_audio? (default true) }
      subtitles: url to .srt/.vtt, or {"segments":[{start,end,text}]}, or [...]
      output: { final_video_url, duration_seconds, clips_used, resolution,
                voiceover, soundtrack, subtitles, clip_audio_preserved }

    Clips are normalized (scale/pad/fps/h264 + AAC 48kHz stereo audio)
    before concat so there is no A/V drift. With preserve_clip_audio
    (default), each clip's native audio is carried through the concat;
    clips without an audio track get a silent track so the concat stays
    uniform. Voiceover (when present) ducks both clip audio and music
    when ducking is on. With preserve_clip_audio=false, the legacy
    behavior applies: clip audio is stripped and only voiceover /
    soundtrack are mixed. All audio is trimmed/padded to the exact
    video duration.
    """
    import subprocess

    clips = params.get("video_clips")
    if not clips or not isinstance(clips, list):
        return {"error": "video_clips[] is required (non-empty array)"}
    clips = sorted(clips, key=lambda c: c.get("shot_index", 0))

    animation_type = params.get("animation_type")
    if animation_type is not None and animation_type not in ("frame-by-frame", "stop-motion"):
        return {"error": "Unsupported animation_type"}

    voiceover_url = params.get("voiceover_url")
    soundtrack_url = params.get("soundtrack_url")
    subtitles = params.get("subtitles")
    music_volume = float(params.get("music_volume", 0.35))
    ducking = bool(params.get("ducking", True))
    preserve_clip_audio = bool(params.get("preserve_clip_audio", True))

    try:
        w, h = params.get("resolution", "1280x720").lower().split("x")
        W, H = int(w), int(h)
    except (ValueError, AttributeError):
        return {"error": "resolution must look like '1280x720'"}
    W -= W % 2
    H -= H % 2  # h264 requires even dimensions

    work_dir = os.path.join(tempfile.gettempdir(), uuid.uuid4().hex)
    os.makedirs(work_dir, exist_ok=True)
    try:
        # 1. download + normalize each clip to identical codec/geometry/fps
        narrated = bool(params.get("narrated_cuts"))
        frame_counts = []
        if narrated:
            if not voiceover_url or preserve_clip_audio:
                return {"error": "Narrated cuts require a separate chapter voice track"}
            voice_path = os.path.join(work_dir, "narration.wav")
            voice_response = requests.get(voiceover_url, timeout=180)
            voice_response.raise_for_status()
            with open(voice_path, "wb") as f:
                f.write(voice_response.content)
            frame_counts = narrated_frame_counts(voice_path, clips)
        norm_files = []
        for i, clip in enumerate(clips):
            url = clip.get("url")
            if not url:
                return {"error": f"video_clips[{i}] missing url"}
            src = os.path.join(work_dir, f"src_{i}.mp4")
            r = requests.get(url, timeout=180)
            r.raise_for_status()
            if len(r.content) > 500 * 1024 * 1024:
                return {"error": f"video_clips[{i}] too large (max 500MB)"}
            with open(src, "wb") as f:
                f.write(r.content)
            norm = os.path.join(work_dir, f"norm_{i}.mp4")
            vf = (f"scale={W}:{H}:force_original_aspect_ratio=decrease,"
                  f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24")
            motion = clip.get("still_motion")
            if motion is not None and (not narrated or motion not in ("push", "pan", "hold")):
                return {"error": f"Invalid illustrated motion for clip {i}"}
            if motion:
                vf = illustrated_filter(W, H, frame_counts[i], motion)
            if narrated and not motion:
                import re
                source_duration = _ffprobe_duration(src)
                if source_duration <= 0:
                    return {"error": f"Cannot time clip {i}"}
                frames = frame_counts[i]
                vf += (f",setpts=(PTS-STARTPTS)*{frames / (24 * source_duration):.8f},fps=24,"
                       f"tpad=stop_mode=clone:stop=-1,trim=end_frame={frames}")
                figure = clip.get("figure")
                if isinstance(figure, str) and re.fullmatch(r"[$£€]?[0-9][0-9,.]{0,15}%?", figure):
                    vf += (f",drawtext=text='{figure}':expansion=none:fontsize={max(14,H//24)}:"
                           "fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=8:"
                           "x=w-tw-w*0.05:y=h*0.07")
            # Fade inside each clip's existing timeline, including seams
            # between sections that will be concatenated later.
            for kind in ("in", "out"):
                color = clip.get(f"fade_{kind}")
                if color is None:
                    continue
                if not narrated or color not in ("black", "white"):
                    return {"error": f"Invalid continuity transition for clip {i}"}
                frames = frame_counts[i]
                if frames >= 3:
                    length = min(4, (frames - 1) // 2)
                    start = 0 if kind == "in" else frames - 1 - length
                    vf += f",fade=t={kind}:s={start}:n={length}:color={color}"
            if animation_type:
                vf = stitch_cadence_filter(vf, animation_type, W, H, i)
            if preserve_clip_audio and _clip_has_audio(src):
                # keep native audio, normalized to AAC 48kHz stereo
                cmd = ["ffmpeg", "-y", "-i", src, "-vf", vf,
                       "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                       "-pix_fmt", "yuv420p",
                       "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
                       "-shortest", norm]
            elif preserve_clip_audio:
                # no audio track: add a silent track so the concat stays uniform
                cmd = ["ffmpeg", "-y", "-i", src,
                       "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
                       "-vf", vf, "-map", "0:v", "-map", "1:a",
                       "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                       "-pix_fmt", "yuv420p",
                       "-c:a", "aac", "-b:a", "192k", "-shortest", norm]
            else:
                # legacy: strip clip audio, video-only concat
                cmd = ["ffmpeg", "-y", "-i", src, "-vf", vf,
                       "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                       "-pix_fmt", "yuv420p", "-an", norm]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
            if proc.returncode != 0:
                return {"error": f"normalize clip {i} failed: {proc.stderr[-400:]}"}
            norm_files.append(norm)

        # 2. concat (demuxer is safe: all clips now uniform)
        list_path = os.path.join(work_dir, "concat.txt")
        with open(list_path, "w") as f:
            for nf in norm_files:
                f.write(f"file '{nf}'\n")
        concat_path = os.path.join(work_dir, "concat.mp4")
        cmd = ["ffmpeg", "-y", "-f", "concat", "-safe", "0",
               "-i", list_path, "-c", "copy", concat_path]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
        if proc.returncode != 0:
            return {"error": f"concat failed: {proc.stderr[-400:]}"}
        total_d = _ffprobe_duration(concat_path)
        if total_d <= 0:
            return {"error": "could not determine concatenated duration"}
        D = f"{total_d:.3f}"

        # 3. download audio tracks
        inputs = ["-i", concat_path]
        has_voice = False
        has_music = False
        if voiceover_url:
            vp = voice_path if narrated else os.path.join(work_dir, "voice.mp3")
            if not narrated:
                r = requests.get(voiceover_url, timeout=180)
                r.raise_for_status()
                with open(vp, "wb") as f:
                    f.write(r.content)
            inputs += ["-i", vp]
            has_voice = True
        if soundtrack_url:
            mp = os.path.join(work_dir, "music.mp3")
            r = requests.get(soundtrack_url, timeout=180)
            r.raise_for_status()
            with open(mp, "wb") as f:
                f.write(r.content)
            inputs += ["-i", mp]
            has_music = True

        # input indices: 0=concat (video+audio when preserving),
        # 1=voice?, 2=music? (voice added before music)
        vi = 1 if has_voice else None
        mi = (2 if has_voice else 1) if has_music else None
        sc = "sidechaincompress=threshold=0.03:ratio=6:attack=300:release=800"

        if preserve_clip_audio:
            clip = f"[0:a]atrim=0:{D},apad=whole_dur={D}[clip];"
            if has_voice and has_music and ducking:
                # NOTE: a filter output feeding a sidechaincompress sidechain
                # AND another filter must be explicitly split — this ffmpeg
                # build drops the second consumer's audio otherwise (voice
                # vanished after ~2.5s in local tests without asplit).
                fc = (clip +
                      f"[{vi}:a]atrim=0:{D},apad=whole_dur={D}[voice];"
                      f"[{mi}:a]volume={music_volume},atrim=0:{D}[music];"
                      f"[voice]asplit=3[voice_sc1][voice_sc2][voice_mix];"
                      f"[clip][voice_sc1]{sc}[duckedclip];"
                      f"[music][voice_sc2]{sc}[duckedmusic];"
                      f"[duckedclip][voice_mix][duckedmusic]amix=inputs=3:"
                      f"duration=first:dropout_transition=0[aout]")
            elif has_voice and has_music:
                fc = (clip +
                      f"[{vi}:a]atrim=0:{D},apad=whole_dur={D}[voice];"
                      f"[{mi}:a]volume={music_volume},atrim=0:{D}[music];"
                      f"[clip][voice][music]amix=inputs=3:"
                      f"duration=first:dropout_transition=0[aout]")
            elif has_voice and ducking:
                fc = (clip +
                      f"[{vi}:a]atrim=0:{D},apad=whole_dur={D}[voice];"
                      f"[voice]asplit=2[voice_sc][voice_mix];"
                      f"[clip][voice_sc]{sc}[duckedclip];"
                      f"[duckedclip][voice_mix]amix=inputs=2:"
                      f"duration=first:dropout_transition=0[aout]")
            elif has_voice:
                fc = (clip +
                      f"[{vi}:a]atrim=0:{D},apad=whole_dur={D}[voice];"
                      f"[clip][voice]amix=inputs=2:"
                      f"duration=first:dropout_transition=0[aout]")
            elif has_music:
                fc = (clip +
                      f"[{mi}:a]volume={music_volume},atrim=0:{D}[music];"
                      f"[clip][music]amix=inputs=2:"
                      f"duration=first:dropout_transition=0[aout]")
            else:
                fc = None
        else:
            if has_voice and has_music and ducking:
                fc = (f"[{vi}:a]atrim=0:{D},apad=whole_dur={D},asetpts=PTS-STARTPTS[voice];"
                      f"[{mi}:a]volume={music_volume},atrim=0:{D}[music];"
                      f"[voice]asplit=2[voice_sc][voice_mix];"
                      f"[music][voice_sc]{sc}[ducked];"
                      f"[voice_mix][ducked]amix=inputs=2:duration=first:dropout_transition=0[aout]")
            elif has_voice and has_music:
                fc = (f"[{vi}:a]atrim=0:{D},apad=whole_dur={D}[voice];"
                      f"[{mi}:a]volume={music_volume},atrim=0:{D}[music];"
                      f"[voice][music]amix=inputs=2:duration=first:dropout_transition=0[aout]")
            elif has_voice:
                fc = f"[{vi}:a]atrim=0:{D},apad=whole_dur={D}[aout]"
            elif has_music:
                fc = f"[{mi}:a]volume={music_volume},atrim=0:{D}[aout]"
            else:
                fc = None

        av_path = os.path.join(work_dir, "av.mp4")
        if fc:
            cmd = (["ffmpeg", "-y"] + inputs +
                   ["-filter_complex", fc, "-map", "0:v", "-map", "[aout]",
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                    "-movflags", "+faststart", av_path])
        elif preserve_clip_audio:
            # clip audio only: carry both streams through untouched
            cmd = (["ffmpeg", "-y"] + inputs +
                   ["-map", "0:v", "-map", "0:a",
                    "-c:v", "copy", "-c:a", "copy",
                    "-movflags", "+faststart", av_path])
        else:
            cmd = (["ffmpeg", "-y"] + inputs +
                   ["-c:v", "copy", "-movflags", "+faststart", av_path])
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
        if proc.returncode != 0:
            return {"error": f"audio mix failed: {proc.stderr[-500:]}"}

        # 4. subtitles -> soft-muxed mov_text track
        final_path = av_path
        srt_text = None
        if subtitles:
            if isinstance(subtitles, str):
                r = requests.get(subtitles, timeout=60)
                r.raise_for_status()
                body = r.text
                srt_text = _vtt_to_srt(body) if "WEBVTT" in body[:32] else body
            elif isinstance(subtitles, dict):
                srt_text = _build_srt(subtitles.get("segments", []))
            elif isinstance(subtitles, list):
                srt_text = _build_srt(subtitles)
        if srt_text and srt_text.strip():
            srt_path = os.path.join(work_dir, "subs.srt")
            with open(srt_path, "w") as f:
                f.write(srt_text)
            subbed_path = os.path.join(work_dir, "final.mp4")
            cmd = ["ffmpeg", "-y", "-i", av_path, "-i", srt_path,
                   "-c", "copy", "-c:s", "mov_text",
                   "-movflags", "+faststart", subbed_path]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
            if proc.returncode != 0:
                return {"error": f"subtitle mux failed: {proc.stderr[-400:]}"}
            final_path = subbed_path

        final_path = apply_stitch_watermark(final_path, os.path.join(work_dir, "branded.mp4"),
                                             work_dir, W, H, params.get("watermark"))
        final_url = upload_file_to_storage(final_path, "capscify/final")
        return {
            "status": "success",
            "output": {
                "final_video_url": final_url,
                "duration_seconds": round(total_d, 2),
                "clips_used": len(norm_files),
                "resolution": f"{W}x{H}",
                "voiceover": has_voice,
                "soundtrack": has_music,
                "subtitles": bool(srt_text and srt_text.strip()),
                "clip_audio_preserved": preserve_clip_audio,
                **({"animation_seconds": round(sum(count for count, clip in zip(frame_counts, clips)
                                                   if not clip.get("still_motion")) / 24, 3),
                    "illustrated_seconds": round(sum(count for count, clip in zip(frame_counts, clips)
                                                     if clip.get("still_motion")) / 24, 3)} if narrated else {}),
                **({"planned_animation_seconds": round(sum(clip["narration_frames"] for clip in clips
                                                           if not clip.get("still_motion")) / 24, 3)}
                   if narrated and all("narration_frames" in clip for clip in clips) else {}),
            },
        }
    finally:
        import shutil
        shutil.rmtree(work_dir, ignore_errors=True)


# routes

ROUTES = {
    "voxai/generate-image": voxai_generate_image,
    "voxai/generate-video": voxai_generate_video,
    "voxai/generate-audio": voxai_generate_audio,
    "voxai/generate-tts": voxai_generate_tts,
    "voxai/lip-sync": voxai_lip_sync,
    "workflow/generate-image": voxai_generate_image,
    "workflow/generate-video": voxai_generate_video,
    "workflow/generate-audio": voxai_generate_audio,
    "workflow/generate-tts": voxai_generate_tts,
    "workflow/lip-sync": voxai_lip_sync,
    "workflow/full-video": workflow_full_video,
    "workflow/stitch": workflow_stitch,
    "storage/list": storage_list,
    "storage/delete": storage_delete,
    "storage/cleanup": storage_cleanup,
    "job/status": job_status,
    "capscify/generate-video": capscify_generate_video,
    "capscify/extract-frame": capscify_extract_frame,
    "capscify/stitch-final": capscify_stitch_final,
}


def handler(event):
    try:
        job_input = event["input"]
        route = job_input.get("route", "")
        params = job_input.get("params", {})

        if not route:
            return {
                "error": "route is required",
                "available_routes": list(ROUTES.keys()),
            }

        handler_fn = ROUTES.get(route)
        if not handler_fn:
            return {
                "error": f"Unknown route: {route}",
                "available_routes": list(ROUTES.keys()),
            }

        return handler_fn(params)

    except Exception as e:
        traceback.print_exc()
        return {"status": "error", "error": str(e)}


runpod.serverless.start({"handler": handler})
