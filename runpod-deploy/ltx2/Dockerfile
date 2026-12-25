# Capscify Studio Mode — LTX-2.x worker image
# Mirrors the runpod-deploy/ltxv-13b pattern, but installs the official
# LTX-2 pipelines package instead of the diffusers LTX pipeline.
#
# Model weights are NOT baked into this image. They are read at job time
# from the attached network volume (VOLUME_ROOT, default /runpod-volume):
#   ltx25/  (LTX-2.5, 71.1GB) and ltx23/ (LTX-2.3, ~70GB).
# The serverless endpoint MUST attach that volume or every job fails
# fast with the exact missing path.

FROM nvidia/cuda:13.2.1-devel-ubuntu24.04

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg git python3-dev python3-venv \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/ltx

ENV PATH="/opt/ltx/bin:${PATH}"
ENV CUDA_HOME=/usr/local/cuda

RUN python3 -m pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cu132 \
    'torch==2.13.0+cu132' 'torchvision==0.28.0+cu132' 'torchaudio==2.11.1+cu132'

COPY requirements.txt /app/
RUN pip install --no-cache-dir -r requirements.txt

# Match the LTX-2 v1.6.3 source used by the current BF16 image.
ARG LTX2_REVISION=c3a7efb18256cba2d76cc32f5b47811d7c9ad642
RUN git init /root/LTX-2 \
    && git -C /root/LTX-2 fetch --depth=1 https://github.com/Lightricks/LTX-2.git "${LTX2_REVISION}" \
    && git -C /root/LTX-2 checkout --detach FETCH_HEAD \
    && pip install --no-cache-dir -e /root/LTX-2/packages/ltx-core -e /root/LTX-2/packages/ltx-pipelines

# Build against the native CUDA toolkit and the installed PyTorch wheel.
# sm_100a covers datacenter Blackwell; sm_120a covers workstation Blackwell.
ARG TORCH_CUDA_ARCH_LIST="10.0 12.0"
RUN nvcc --version \
    && pip install --no-cache-dir 'setuptools>=77' wheel ninja \
    && MAX_JOBS=2 TORCH_CUDA_ARCH_LIST="${TORCH_CUDA_ARCH_LIST}" \
       pip install --no-cache-dir --no-build-isolation -e /root/LTX-2/packages/ltx-kernels

# A package-only check can pass even when upstream skips the NVFP4 extension.
RUN python3 -c "import importlib.util as u; assert u.find_spec('ltx_pipelines'), 'ltx_pipelines missing'; assert u.find_spec('ltx_kernels'), 'ltx_kernels missing'; assert u.find_spec('nvfp4_cpp'), 'NVFP4 extension missing'; print('ltx_pipelines and NVFP4 kernels OK')" \
    && python3 -c "import torch; import nvfp4_cpp; assert torch.version.cuda == '13.2', torch.version.cuda; print('NVFP4 extension loads with PyTorch', torch.__version__, 'and CUDA', torch.version.cuda)"

COPY handler.py /app/

CMD ["python3", "-u", "/app/handler.py"]
