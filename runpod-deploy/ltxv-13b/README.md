# LTX-Video 0.9.8 13B distilled benchmark

Deploy the SHA-tagged image from the 13B workflow on a separate RunPod endpoint. Mount the Diffusers checkpoint at `MODEL_PATH` (default `/runpod-volume/ltxv-13b-distilled`). For a new volume:

```sh
hf download Lightricks/LTX-Video-0.9.8-13B-distilled \
  --revision 7c64400e1861cc0d7b98d570a1926d5408ec60cd \
  --include model_index.json 'scheduler/*' 'text_encoder/*' 'tokenizer/*' 'transformer/*' 'vae/*' \
  --local-dir /runpod-volume/ltxv-13b-distilled
```

- Send `prompt`, an HTTPS `image_url`, `duration_seconds` of 10, 15 or 20, and a fixed `seed`. Defaults are 1280×704 after alignment, 24 fps and 8 steps. `fps: 30` matches the FramePack benchmark. Frames are sampled in a valid `8n+1` window and trimmed to exactly the requested duration. The legacy `num_frames` field still rounds down to a valid window.
- `image_strength` defaults to 1.0 and maps to Diffusers `LTXVideoCondition(image=..., frame_index=0, strength=...)`. With an HTTPS `end_image_url`, both images use the same strength. Diffusers 0.35.2 positions the final condition at `sampling_frames - 1` (240 for a 10-second, 24 fps clip), in the model's 241-frame sample. The exporter selects 240 frames across that span and uses the resized source keyframes at the beginning and end before MP4 compression. Leaving out the end image keeps the opening-only benchmark behavior.
- On CUDA capability 8.9 or newer, Diffusers stores eligible transformer weights in FP8 E4M3 and casts them to BF16 for computation. This is weight-storage casting, with BF16 T5 and VAE. Older GPUs use BF16. The response reports whether casting was enabled. `cpu_offload: true` enables Diffusers model CPU offload, and defaults to false. A CUDA OOM returns the original error without retrying inference.
- See the [FramePack benchmark README](../framepack/README.md) for R2 settings, the output contract and the cost calculation.
