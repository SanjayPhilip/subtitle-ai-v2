"""Async wrapper for Faster-Whisper with model caching and error handling"""
import asyncio
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import List, Optional, Dict, Any, Callable
import logging
import time
import warnings

# Fix for PyTorch 2.6+ weights_only issue
import torch.serialization
from pathlib import Path
from pathlib import Path
original_add_safe_globals = getattr(torch.serialization, 'add_safe_globals', None)
if original_add_safe_globals is not None:
    torch.serialization.add_safe_globals([Path])

import torch

from faster_whisper import WhisperModel

logger = logging.getLogger(__name__)


class WhisperEngineError(Exception):
    pass


class WhisperEngine:
    _instance = None
    _model = None
    _lock = asyncio.Lock()

    def __new__(cls, *args, **kwargs):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __init__(self, model_size: str = "large-v3", device: str = "auto"):
        if self._model is not None:
            return

        self.model_size = model_size
        self.device = self._detect_device(device)
        self.compute_type = self._select_compute_type()
        self.executor = ThreadPoolExecutor(max_workers=1)
        self._model_loaded = False

        logger.info(f"Loading Whisper model: {model_size} on {self.device} ({self.compute_type})")
        try:
            self._model = WhisperModel(
                model_size,
                device=self.device,
                compute_type=self.compute_type,
                download_root="./models",
                local_files_only=False,
            )
            self._model_loaded = True
            logger.info("Model loaded successfully")
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            raise WhisperEngineError(f"Model loading failed: {str(e)}")

    def _detect_device(self, preferred: str) -> str:
        if preferred == "auto":
            if torch.cuda.is_available():
                logger.info(f"CUDA available: {torch.cuda.get_device_name(0)}")
                return "cuda"
            return "cpu"
        return preferred

    def _select_compute_type(self) -> str:
        if self.device == "cuda":
            try:
                if torch.cuda.is_available():
                    capability = torch.cuda.get_device_capability()
                    if capability[0] >= 7:
                        return "float16"
            except Exception:
                pass
            return "int8_float16"
        return "int8"

    def is_loaded(self) -> bool:
        return self._model_loaded

    async def transcribe(
        self,
        audio_path: Path,
        language: Optional[str] = None,
        task: str = "transcribe",
        progress_callback: Optional[Callable[[int], None]] = None
    ) -> List[Dict[str, Any]]:
        """Async transcription using thread pool."""
        if not self._model_loaded:
            raise WhisperEngineError("Model not loaded")

        loop = asyncio.get_event_loop()

        def _transcribe():
            segments, info = self._model.transcribe(
                str(audio_path),
                language=language,
                task=task,
                beam_size=5,
                best_of=5,
                condition_on_previous_text=True,
                vad_filter=True,
                vad_parameters=dict(
                    min_silence_duration_ms=500,
                    max_speech_duration_s=30,
                ),
                word_timestamps=False,
            )

            results = []
            total_duration = info.duration if info else 0

            for i, segment in enumerate(segments):
                results.append({
                    "id": i + 1,
                    "start": segment.start,
                    "end": segment.end,
                    "text": segment.text.strip(),
                    "confidence": segment.avg_logprob,
                    "no_speech_prob": getattr(segment, 'no_speech_prob', 0),
                })

            return results, info

        try:
            start_time = time.time()
            results, info = await loop.run_in_executor(
                self.executor,
                _transcribe
            )
            elapsed = time.time() - start_time

            detected_language = info.language if info else language
            logger.info(f"Transcription completed: {len(results)} segments, {elapsed:.1f}s, lang={detected_language}")

            return results

        except Exception as e:
            logger.error(f"Transcription failed: {e}")
            raise WhisperEngineError(f"Transcription failed: {str(e)}")

    async def detect_language(self, audio_path: Path) -> str:
        """Detect language from audio sample"""
        loop = asyncio.get_event_loop()

        def _detect():
            segments, info = self._model.transcribe(
                str(audio_path),
                task="transcribe",
                vad_filter=True,
                condition_on_previous_text=False,
            )
            return info.language if info else "en"

        try:
            return await loop.run_in_executor(self.executor, _detect)
        except Exception as e:
            logger.warning(f"Language detection failed: {e}")
            return "en"

    def get_model_info(self) -> Dict[str, Any]:
        return {
            "size": self.model_size,
            "device": self.device,
            "compute_type": self.compute_type,
            "loaded": self._model_loaded,
            "cuda_available": torch.cuda.is_available(),
            "cuda_device": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
        }
