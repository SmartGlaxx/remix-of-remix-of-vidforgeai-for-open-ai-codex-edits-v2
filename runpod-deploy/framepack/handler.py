"""Headless adapter for the upstream forward-only FramePack F1 sampler."""
import os
from contextlib import contextmanager
from pathlib import Path

from benchmark_video import common_inputs, integer, run_video, seconds

MODEL = "lllyasviel/FramePack_F1_I2V_HY_20250503"
ROOT = Path(os.getenv("FRAMEPACK_MODEL_PATH", "/runpod-volume/framepack"))
WINDOW = 9
_loaded = None


def parse_input(inputs):
    params = common_inputs(inputs)
    if not inputs.get("image_url"):
        raise ValueError("FramePack F1 requires image_url.")
    fps = integer(inputs, "fps", 30, 30, 30)
    frames = seconds(inputs) * fps
    return {
        **params, "frames": frames, "fps": fps, "width": 1280, "height": 704,
        "sections": (frames - 1 + WINDOW * 4 - 1) // (WINDOW * 4),
        "steps": integer(inputs, "num_inference_steps", 25, 1, 100),
    }


def load_models(offload):
    global _loaded
    import torch
    from diffusers import AutoencoderKLHunyuanVideo
    from transformers import (
        CLIPTextModel, CLIPTokenizer, LlamaModel, LlamaTokenizerFast, SiglipImageProcessor, SiglipVisionModel,
    )
    from diffusers_helper.models.hunyuan_video_packed import HunyuanVideoTransformer3DModelPacked

    if _loaded is not None and _loaded[0] == offload:
        return _loaded[1]
    if _loaded is not None:
        _loaded = None
        torch.cuda.empty_cache()
    f1, hy, vision = [str(ROOT / name) for name in ("f1", "hunyuan", "redux")]
    for path in ("f1/config.json", "hunyuan/text_encoder/config.json", "redux/image_encoder/config.json"):
        if not (ROOT / path).is_file():
            raise FileNotFoundError(f"Missing FramePack weight files at {ROOT / path}. See the FramePack README.")
    local = {"local_files_only": True}
    half = {**local, "torch_dtype": torch.float16}
    models = {
        "llama": LlamaModel.from_pretrained(hy, subfolder="text_encoder", **half),
        "clip": CLIPTextModel.from_pretrained(hy, subfolder="text_encoder_2", **half),
        "llama_tokenizer": LlamaTokenizerFast.from_pretrained(hy, subfolder="tokenizer", **local),
        "clip_tokenizer": CLIPTokenizer.from_pretrained(hy, subfolder="tokenizer_2", **local),
        "vae": AutoencoderKLHunyuanVideo.from_pretrained(hy, subfolder="vae", **half),
        "processor": SiglipImageProcessor.from_pretrained(vision, subfolder="feature_extractor", **local),
        "vision": SiglipVisionModel.from_pretrained(vision, subfolder="image_encoder", **half),
        "transformer": HunyuanVideoTransformer3DModelPacked.from_pretrained(f1, torch_dtype=torch.bfloat16, **local),
    }
    for name in ("llama", "clip", "vae", "vision", "transformer"):
        models[name].eval().requires_grad_(False)
        if not offload:
            models[name].to("cuda")
    models["vae"].enable_slicing()
    models["vae"].enable_tiling()
    models["transformer"].high_quality_fp32_output_for_inference = True
    _loaded = (offload, models)
    return models


@contextmanager
def stage(offload, *models):
    if not offload:
        yield
        return
    try:
        for model in models:
            model.to("cuda")
        yield
    finally:
        for model in models:
            model.to("cpu")


def generate(models, params, image, path):
    import numpy as np
    import torch
    from diffusers_helper.clip_vision import hf_clip_vision_encode
    from diffusers_helper.hunyuan import encode_prompt_conds, vae_decode
    from diffusers_helper.pipelines.k_diffusion_hunyuan import sample_hunyuan
    from diffusers_helper.utils import crop_or_pad_yield_mask, resize_and_center_crop, save_bcthw_as_mp4, soft_append_bcthw

    width, height = params["width"], params["height"]
    offload = params["cpu_offload"]
    vae, transformer = models["vae"], models["transformer"]
    with stage(offload, models["llama"], models["clip"]):
        prompt, pool = encode_prompt_conds(
            params["prompt"], models["llama"], models["clip"], models["llama_tokenizer"], models["clip_tokenizer"],
        )
    prompt = prompt.to(torch.bfloat16)
    neg_prompt, neg_mask = crop_or_pad_yield_mask(torch.zeros_like(prompt), length=512)
    prompt, mask = crop_or_pad_yield_mask(prompt, length=512)
    pool = pool.to(torch.bfloat16)
    image_np = resize_and_center_crop(np.asarray(image), target_width=width, target_height=height)
    with stage(offload, models["vision"]):
        embedding = hf_clip_vision_encode(image_np, models["processor"], models["vision"]).last_hidden_state
    embedding = embedding.to(torch.bfloat16)
    with stage(offload, vae):
        pixels = torch.from_numpy(image_np).to(device="cuda", dtype=vae.dtype).permute(2, 0, 1)[None, :, None]
        rng = torch.Generator("cuda").manual_seed(params["seed"])
        start = vae.encode(pixels / 127.5 - 1).latent_dist.sample(generator=rng).cpu() * vae.config.scaling_factor

    # Follow the F1 forward sampler: a fixed source latent, plus three
    # temporal scales of recent history in each autoregressive window.
    sizes = [1, 16, 2, 1, WINDOW]
    src_idx, history_4_idx, history_2_idx, history_1_idx, new_idx = torch.arange(sum(sizes))[None].split(sizes, dim=1)
    history = torch.cat([start.new_zeros(1, 16, 19, height // 8, width // 8), start], dim=2)
    generator = torch.Generator("cpu").manual_seed(params["seed"])
    with stage(offload, transformer):
        for _ in range(params["sections"]):
            transformer.initialize_teacache(enable_teacache=False)
            older, recent, latest = history[:, :, -19:].split([16, 2, 1], dim=2)
            sampled = sample_hunyuan(
                transformer=transformer, sampler="unipc", width=width, height=height, frames=WINDOW * 4 - 3,
                real_guidance_scale=1.0, distilled_guidance_scale=10.0, guidance_rescale=0.0,
                num_inference_steps=params["steps"], generator=generator, device=torch.device("cuda"), dtype=torch.bfloat16,
                prompt_embeds=prompt, prompt_embeds_mask=mask, prompt_poolers=pool,
                negative_prompt_embeds=neg_prompt, negative_prompt_embeds_mask=neg_mask, negative_prompt_poolers=torch.zeros_like(pool),
                image_embeddings=embedding, latent_indices=new_idx,
                clean_latents=torch.cat([start, latest], dim=2), clean_latent_indices=torch.cat([src_idx, history_1_idx], dim=1),
                clean_latents_2x=recent, clean_latent_2x_indices=history_2_idx,
                clean_latents_4x=older, clean_latent_4x_indices=history_4_idx,
            )
            history = torch.cat([history, sampled.to(history)], dim=2)

    # Decode overlapping windows as in the upstream F1 demo.
    history = history[:, :, 19:]
    with stage(offload, vae):
        video = vae_decode(history[:, :, :1 + WINDOW], vae).cpu()
        for section in range(2, params["sections"] + 1):
            end = 1 + section * WINDOW
            current = vae_decode(history[:, :, end - WINDOW * 2:end], vae).cpu()
            video = soft_append_bcthw(video, current, WINDOW * 4 - 3)
    if video.shape[2] < params["frames"]:
        raise RuntimeError(f"FramePack decoded {video.shape[2]} frames, expected at least {params['frames']}.")
    save_bcthw_as_mp4(video[:, :, :params["frames"]], str(path), fps=params["fps"], crf=16)
    return {"fp8_enabled": False, "sampling_frames": 1 + params["sections"] * WINDOW * 4}


def handler(job):
    try:
        inputs = job["input"]
        return run_video("framepack", MODEL, parse_input(inputs), inputs["image_url"], load_models, generate)
    except Exception as error:
        return {"status": "error", "error": str(error)}


if __name__ == "__main__":
    import runpod

    runpod.serverless.start({"handler": handler})
