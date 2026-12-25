FROM pytorch/pytorch:2.7.1-cuda12.8-cudnn9-runtime
ENV HF_HUB_OFFLINE=1
WORKDIR /app
COPY ltxv-13b/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt && \
    python -c 'from diffusers import LTXConditionPipeline, LTXVideoTransformer3DModel; from diffusers.pipelines.ltx.pipeline_ltx_condition import LTXVideoCondition; from diffusers.utils import export_to_video; assert hasattr(LTXVideoTransformer3DModel, "enable_layerwise_casting"); LTXVideoCondition(image=None, frame_index=0, strength=1)'
COPY benchmark_video.py ltxv-13b/handler.py ./
CMD ["python", "-u", "handler.py"]
