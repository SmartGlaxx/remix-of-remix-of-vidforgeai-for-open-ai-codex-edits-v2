import math
import os
from functools import partial
from pathlib import Path

from benchmark_video import common_inputs, download_image, integer, run_video, seconds, validate_image_url

MODEL = "Lightricks/LTX-Video-0.9.8-13B-distilled"
MODEL_PATH = os.getenv("MODEL_PATH", "/runpod-volume/ltxv-13b-distilled")
_loaded = None


def parse_input(inputs):
    params = common_inputs(inputs, allow_end_image=True)
    if "end_image_url" in inputs:
        validate_image_url(inputs["end_image_url"], "end_image_url")
        if not (inputs.get("image_url") or inputs.get("reference_images")):
            raise ValueError("image_url is required with end_image_url.")
    fps = integer(inputs, "fps", 24, 1, 60)
    if "duration_seconds" in inputs and "num_frames" in inputs:
        raise ValueError("Choose duration_seconds or num_frames.")
    if "num_frames" in inputs:
        requested = integer(inputs, "num_frames", 97, 9, 3600)
        frames = ((requested - 1) // 8) * 8 + 1
    else:
        frames = seconds(inputs) * fps
    strength = inputs.get("image_strength", 1.0)
    if type(strength) not in (int, float) or not 0 <= strength <= 1:
        raise ValueError("image_strength must be between 0 and 1.")
    guidance = inputs.get("guidance_scale", 1.0)
    if type(guidance) not in (int, float) or not math.isfinite(guidance) or guidance < 1:
        raise ValueError("guidance_scale must be finite and at least 1.")
    return {
        **params, "fps": fps, "frames": frames,
        "sampling_frames": ((frames + 6) // 8) * 8 + 1,
        "width": (integer(inputs, "width", 1280, 32, 1920) // 32) * 32,
        "height": (integer(inputs, "height", 720, 32, 1920) // 32) * 32,
        "image_strength": strength,
        "steps": integer(inputs, "num_inference_steps", 8, 1, 100),
        "guidance": guidance,
        "negative_prompt": inputs.get("negative_prompt", "inconsistent motion, blurry, jittery, distorted"),
    }


def load_models(offload):
    global _loaded
    import torch
    from diffusers import LTXConditionPipeline

    if _loaded is not None and _loaded[0] == offload:
        return _loaded[1:]
    if _loaded is not None:
        _loaded = None
        torch.cuda.empty_cache()
    path = Path(MODEL_PATH)
    if not (path / "model_index.json").is_file():
        raise FileNotFoundError(f"Missing local {MODEL} Diffusers weights at {path}.")
    pipe = LTXConditionPipeline.from_pretrained(path, torch_dtype=torch.bfloat16, local_files_only=True)
    # FP8 transformer weight storage, with BF16 compute. Leave T5 and VAE in BF16.
    fp8_enabled = False
    if torch.cuda.get_device_capability() >= (8, 9):
        pipe.transformer.enable_layerwise_casting(
            storage_dtype=torch.float8_e4m3fn, compute_dtype=torch.bfloat16, non_blocking=False,
        )
        fp8_enabled = any(weight.dtype == torch.float8_e4m3fn for weight in pipe.transformer.parameters())
        if not fp8_enabled:
            raise RuntimeError("FP8 casting was requested but no transformer weights were cast.")
    if offload:
        pipe.enable_model_cpu_offload()
    else:
        pipe.to("cuda")
    pipe.vae.enable_tiling()
    _loaded = (offload, pipe, fp8_enabled)
    return pipe, fp8_enabled


def keyframe_conditions(condition, params, image, end_image):
    if image is None:
        return None
    strength = params["image_strength"]
    conditions = [condition(image=image, frame_index=0, strength=strength)]
    if end_image is not None:
        # Diffusers positions conditions on the sampled pixel-frame timeline (8n+1).
        conditions.append(condition(image=end_image, frame_index=params["sampling_frames"] - 1, strength=strength))
    return conditions


def export_frames(sampled, params, image, end_image):
    count = params["frames"]
    required = params["sampling_frames"] if end_image is not None else count
    if len(sampled) < required:
        raise RuntimeError(f"LTX returned {len(sampled)} frames, expected at least {required}.")
    if end_image is None:
        return sampled[:count]
    # Sample across the entire window, then use the actual keyframes at the
    # endpoints. Diffusers' VAE and late-frame condition do not copy source pixels.
    last = params["sampling_frames"] - 1
    frames = [sampled[round(i * last / (count - 1))] for i in range(count)]
    frames[0], frames[-1] = image, end_image
    return frames


def generate(state, params, image, path, *, end_image=None):
    import torch
    from diffusers.pipelines.ltx.pipeline_ltx_condition import LTXVideoCondition
    from diffusers.utils import export_to_video

    pipe, fp8_enabled = state
    if end_image is not None:
        from PIL import Image

        size = (params["width"], params["height"])
        image = image.resize(size, Image.Resampling.LANCZOS)
        end_image = end_image.resize(size, Image.Resampling.LANCZOS)
    conditions = keyframe_conditions(LTXVideoCondition, params, image, end_image)
    frames = pipe(
        prompt=params["prompt"], negative_prompt=params["negative_prompt"],
        width=params["width"], height=params["height"], num_frames=params["sampling_frames"],
        num_inference_steps=params["steps"], guidance_scale=params["guidance"],
        decode_timestep=0.05, image_cond_noise_scale=0.025, conditions=conditions,
        generator=torch.Generator(device="cuda").manual_seed(params["seed"]), output_type="pil",
    ).frames[0]
    export_to_video(export_frames(frames, params, image, end_image), str(path), fps=params["fps"], macro_block_size=1)
    return {"fp8_enabled": fp8_enabled, "sampling_frames": params["sampling_frames"]}


def handler(job):
    try:
        inputs = job["input"]
        params = parse_input(inputs)
        references = inputs.get("reference_images", [])
        image_url = inputs.get("image_url") or (references[0] if references else None)
        end_url = inputs.get("end_image_url")
        render = partial(generate, end_image=download_image(end_url)) if end_url else generate
        return run_video("ltxv-13b", MODEL, params, image_url, load_models, render)
    except Exception as error:
        return {"status": "error", "error": str(error)}


if __name__ == "__main__":
    import runpod

    runpod.serverless.start({"handler": handler})
