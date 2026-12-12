FROM runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libsndfile1 ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# Keep the three CUDA wheels compatible with each other when installing dependencies.
COPY pytorch-cu124.txt .
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cu124 -r pytorch-cu124.txt
RUN pip uninstall -y torchao || true

COPY requirements.txt .
RUN pip install --no-cache-dir -c pytorch-cu124.txt -r requirements.txt

# quick import check
RUN python3 -c "import torch; assert torch.version.cuda == '12.4'; from diffusers import StableAudioPipeline; print('StableAudioPipeline OK')"

COPY handler.py .

CMD ["python3", "-u", "handler.py"]
