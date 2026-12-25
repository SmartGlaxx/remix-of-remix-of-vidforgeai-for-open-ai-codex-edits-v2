FROM pytorch/pytorch:2.7.1-cuda12.8-cudnn9-runtime
ARG FRAMEPACK_REVISION=97fe5dbe06ac1f337ece08935b1076a35eefeeb9
ENV HF_HUB_OFFLINE=1 PYTHONPATH=/opt/framepack
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/* && \
    git init /opt/framepack && git -C /opt/framepack fetch --depth=1 https://github.com/lllyasviel/FramePack.git "$FRAMEPACK_REVISION" && \
    git -C /opt/framepack checkout --detach FETCH_HEAD
WORKDIR /app
COPY framepack/requirements.txt ./
RUN pip install --no-cache-dir torchvision==0.22.1 --index-url https://download.pytorch.org/whl/cu128 && \
    pip install --no-cache-dir -r requirements.txt && \
    python -c 'import av; from torchvision.io import write_video; from diffusers_helper.pipelines.k_diffusion_hunyuan import sample_hunyuan; from diffusers_helper.models.hunyuan_video_packed import HunyuanVideoTransformer3DModelPacked; from diffusers_helper.hunyuan import vae_decode'
COPY benchmark_video.py framepack/handler.py ./
CMD ["python", "-u", "handler.py"]
