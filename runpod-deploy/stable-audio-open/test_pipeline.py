"""Run the real initializer without downloading weights or starting RunPod."""
import importlib.util
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch


class PipelineTest(unittest.TestCase):
    def setUp(self):
        self.load = Mock()
        modules = {"diffusers": SimpleNamespace(StableAudioPipeline=SimpleNamespace(from_pretrained=self.load)),
                   "torch": Mock(), "runpod": Mock(), "soundfile": Mock()}
        self.enterContext(patch.dict(sys.modules, modules))
        spec = importlib.util.spec_from_file_location("audio_handler", Path(__file__).with_name("handler.py"))
        self.handler = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.handler)

    def test_no_slicing_method_and_warm_reuse(self):
        model = SimpleNamespace()
        self.load.return_value.to.return_value = model
        self.handler.load_model()
        self.handler.load_model()
        self.assertIs(self.handler.pipe, model)
        self.load.assert_called_once()

    def test_optional_slicing(self):
        model = self.load.return_value.to.return_value
        self.handler.load_model()
        model.enable_vae_slicing.assert_called_once_with()

    def test_failed_initialization_is_not_cached(self):
        self.load.return_value.to.side_effect = RuntimeError("GPU unavailable")
        with self.assertRaises(RuntimeError):
            self.handler.load_model()
        self.assertIsNone(self.handler.pipe)
