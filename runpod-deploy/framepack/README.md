# FramePack F1 silent-video benchmark

Use a separate RunPod endpoint with the SHA-tagged image from the FramePack workflow. The adapter uses the forward-only FramePack F1 sampler from upstream FramePack at `97fe5dbe06ac1f337ece08935b1076a35eefeeb9`. It supports an opening image only. F1 has no end-frame conditioning in this worker.

## Volume weights

Set `FRAMEPACK_MODEL_PATH=/runpod-volume/framepack`. Download these three snapshots into that directory from a temporary pod with the volume mounted. Use a Hugging Face read token locally if the service requires authentication.

```sh
python -m pip install 'huggingface_hub>=0.34,<1'

hf download lllyasviel/FramePack_F1_I2V_HY_20250503 \
  --revision ab239828e0b384fed75580f186f078717d4020f7 \
  --include config.json 'diffusion_pytorch_model*.safetensors' diffusion_pytorch_model.safetensors.index.json \
  --local-dir /runpod-volume/framepack/f1

hf download hunyuanvideo-community/HunyuanVideo \
  --revision e8c2aaa66fe3742a32c11a6766aecbf07c56e773 \
  --include 'text_encoder/*' 'text_encoder_2/*' 'tokenizer/*' 'tokenizer_2/*' 'vae/*' \
  --local-dir /runpod-volume/framepack/hunyuan

hf download lllyasviel/flux_redux_bfl \
  --revision 45b801affc54ff2af4e5daf1b282e0921901db87 \
  --include 'image_encoder/*' 'feature_extractor/*' \
  --local-dir /runpod-volume/framepack/redux
```

Required weight files total **42.87 GB** (decimal, about 39.92 GiB). Budget at least 50 GB free for the checkpoint files and download overhead. The commands also fetch the config, index, tokenizer, and processor files. Runtime uses `local_files_only=True` with Hugging Face offline mode.

| Folder | Weight files |
|---|---|
| `f1` | `diffusion_pytorch_model-00001-of-00003.safetensors`, `diffusion_pytorch_model-00002-of-00003.safetensors`, `diffusion_pytorch_model-00003-of-00003.safetensors` |
| `hunyuan/text_encoder` | `model-00001-of-00004.safetensors`, `model-00002-of-00004.safetensors`, `model-00003-of-00004.safetensors`, `model-00004-of-00004.safetensors` |
| `hunyuan/text_encoder_2` | `model.safetensors` |
| `hunyuan/vae` | `diffusion_pytorch_model.safetensors` |
| `redux/image_encoder` | `model.safetensors` |

## Request and measurement

Send `{"input":{"prompt":"A character gestures toward a chart","image_url":"https://your-storage.example/opening.png","duration_seconds":15,"seed":42}}`. The landscape benchmark bucket is 1280×704 at native 30 fps, with 25 sampling steps and TeaCache disabled. The worker renders forward windows and trims the silent MP4 to 300, 450, or 600 frames. `cpu_offload` defaults to false and optionally moves model groups to the GPU only for their stage. Fixed seeds seed both the opening latent and the sampler. GPU or dependency changes can still affect the result.

Both benchmark endpoints use `BUCKET_ENDPOINT_URL`, `BUCKET_ACCESS_KEY_ID`, `BUCKET_SECRET_ACCESS_KEY`, `BUCKET_NAME`, and the required HTTPS `BUCKET_PUBLIC_BASE_URL` for R2. Outputs go under `benchmarks/framepack/` or `benchmarks/ltxv-13b/`.

The output includes `model_used`, `peak_vram_gb` (decimal GB from CUDA's max allocated bytes, including loaded GPU allocations), `generation_seconds` (after model load, through MP4 encoding, before upload), `resolution`, `fps`, `frames`, `seed`, `offload_used`, `fp8_enabled`, and the video URL. For billing, use RunPod's observed billed time and the endpoint rate, including cold starts, uploads, and idle time where billed.

Run one 10-, 15-, and 20-second clip on each isolated endpoint, using the same prompt, reference, seed, and 30 fps. Compare against the existing LTX-2.5 NVFP4 trace. Estimate 12-minute GPU cost as `ceil(720 / clip_seconds) × cost_per_clip × 1.15` to budget 15% for retakes. Add billed idle time, storage, and production audio costs without double-counting them. The acceptance budget is under US$6.97 (about CA$10).
