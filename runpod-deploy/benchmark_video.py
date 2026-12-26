"""Common interfaces for the isolated silent-video benchmark workers."""
import os
import secrets
import tempfile
import time
import uuid
from io import BytesIO
from pathlib import Path
from urllib.parse import quote, urlsplit


def integer(inputs, key, default, minimum, maximum):
    value = inputs.get(key, default)
    if type(value) is not int or not minimum <= value <= maximum:
        raise ValueError(f"{key} must be an integer from {minimum} to {maximum}.")
    return value


def seconds(inputs):
    value = integer(inputs, "duration_seconds", 10, 10, 20)
    if value not in (10, 15, 20):
        raise ValueError("duration_seconds must be 10, 15, or 20.")
    return value


def common_inputs(inputs, *, allow_end_image=False):
    prompt = inputs.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("prompt is required.")
    if inputs.get("last_frame_url") or (inputs.get("end_image_url") and not allow_end_image):
        raise ValueError("This benchmark only accepts opening-frame conditioning.")
    return {
        "prompt": prompt,
        "seed": integer(inputs, "seed", secrets.randbits(32), 0, 2**63 - 1),
        "cpu_offload": boolean(inputs, "cpu_offload"),
    }


def boolean(inputs, key):
    value = inputs.get(key, False)
    if type(value) is not bool:
        raise ValueError(f"{key} must be a boolean.")
    return value


def validate_image_url(url, field="image_url"):
    if not isinstance(url, str) or urlsplit(url).scheme != "https":
        raise ValueError(f"{field} must be an HTTPS image URL.")


def download_image(url):
    import requests
    from PIL import Image

    validate_image_url(url)
    with requests.get(url, stream=True, timeout=30) as response:
        response.raise_for_status()
        if not response.headers.get("content-type", "").startswith("image/"):
            raise ValueError("image_url did not return an image.")
        data = BytesIO()
        for chunk in response.iter_content(chunk_size=64 * 1024):
            data.write(chunk)
            if data.tell() > 20 * 1024 * 1024:
                raise ValueError("Image exceeds 20 MiB.")
    return Image.open(data).convert("RGB")


def public_url(base, key):
    parsed = urlsplit(base.strip())
    if parsed.scheme != "https" or not parsed.hostname or parsed.query or parsed.fragment:
        raise ValueError("BUCKET_PUBLIC_BASE_URL must be a public HTTPS base URL.")
    return f"{base.strip().rstrip('/')}/{quote(key, safe='/')}"


def upload_video(path, prefix):
    import boto3
    from botocore.config import Config
    from boto3.s3.transfer import S3UploadFailedError
    from botocore.exceptions import BotoCoreError, ClientError

    key = f"benchmarks/{prefix}/{uuid.uuid4().hex}.mp4"
    url = public_url(os.environ.get("BUCKET_PUBLIC_BASE_URL", ""), key)
    client = boto3.client(
        "s3", endpoint_url=os.environ["BUCKET_ENDPOINT_URL"],
        aws_access_key_id=os.environ["BUCKET_ACCESS_KEY_ID"],
        aws_secret_access_key=os.environ["BUCKET_SECRET_ACCESS_KEY"],
        region_name="auto", config=Config(signature_version="s3v4"),
    )
    bucket = os.environ["BUCKET_NAME"]
    for delay in (0, 2, 5):
        if delay:
            time.sleep(delay)
        try:
            client.upload_file(str(path), bucket, key, ExtraArgs={"ContentType": "video/mp4"})
            return url
        except (BotoCoreError, ClientError, S3UploadFailedError) as error:
            last_error = error
    raise last_error


def metadata(model, params, elapsed, peak_bytes, **extra):
    return {
        "model_used": model,
        "peak_vram_gb": round(peak_bytes / 1e9, 3),
        "generation_seconds": round(elapsed, 3),
        "resolution": f"{params['width']}x{params['height']}",
        "fps": params["fps"],
        "frames": params["frames"],
        "duration": params["frames"] / params["fps"],
        "seed": params["seed"],
        "offload_used": params["cpu_offload"],
        "format": "mp4",
        **extra,
    }


def run_video(prefix, model, params, image_url, load, generate):
    import torch

    image = download_image(image_url) if image_url else None
    if not torch.cuda.is_available():
        raise RuntimeError("A CUDA GPU is required for this benchmark.")
    state = load(params["cpu_offload"])
    torch.cuda.synchronize()
    torch.cuda.reset_peak_memory_stats()
    with tempfile.TemporaryDirectory() as directory:
        path = Path(directory) / "clip.mp4"
        started = time.perf_counter()
        with torch.inference_mode():
            extra = generate(state, params, image, path)
        torch.cuda.synchronize()
        elapsed = time.perf_counter() - started
        peak = torch.cuda.max_memory_allocated()
        url = upload_video(path, prefix)
    return {"status": "success", "output": metadata(model, params, elapsed, peak, url=url, **extra)}
