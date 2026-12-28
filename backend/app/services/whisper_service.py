"""Local Speech-to-Text service using Faster-Whisper.

Optimized for RTX 3050 4GB + 16GB RAM laptops:
- Runs on CPU with int8 quantization by default so VRAM stays free for Gemma 3:4B.
- Lazy-loads once and caches the model in memory to avoid reload overhead.
- Transcribes completed audio recordings (NOT real-time streaming).
"""
import asyncio
import importlib.util
import logging
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Dict, Optional

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


class WhisperUnavailableError(RuntimeError):
    """Raised when Faster-Whisper is not installed or fails to load/transcribe."""


class WhisperService:
    def __init__(self) -> None:
        self.model_size = settings.WHISPER_MODEL
        self.device = settings.WHISPER_DEVICE
        self.compute_type = settings.WHISPER_COMPUTE_TYPE
        self.language = settings.WHISPER_LANGUAGE
        self.beam_size = settings.WHISPER_BEAM_SIZE
        self._model = None
        self._load_lock = threading.Lock()
        self._transcribe_lock = threading.Lock()
        self._load_error: Optional[str] = None

    def is_package_installed(self) -> bool:
        return importlib.util.find_spec("faster_whisper") is not None

    def check_status(self) -> Dict[str, Any]:
        installed = self.is_package_installed()
        if not installed:
            return {
                "service": "faster_whisper",
                "installed": False,
                "loaded": False,
                "model": self.model_size,
                "device": self.device,
                "compute_type": self.compute_type,
                "status": "not_installed",
                "message": "faster-whisper is not installed yet.",
                "setup_instructions": [
                    "Run: pip install faster-whisper",
                    "On first transcription, the model weights will download once and cache locally.",
                ],
            }
        if self._load_error:
            return {
                "service": "faster_whisper",
                "installed": True,
                "loaded": False,
                "model": self.model_size,
                "device": self.device,
                "compute_type": self.compute_type,
                "status": "error",
                "message": f"Faster-Whisper failed to initialize: {self._load_error}",
                "setup_instructions": [
                    "Verify WHISPER_MODEL, WHISPER_DEVICE, and WHISPER_COMPUTE_TYPE in backend/.env",
                    "On CPU, use WHISPER_DEVICE=cpu and WHISPER_COMPUTE_TYPE=int8.",
                ],
            }
        return {
            "service": "faster_whisper",
            "installed": True,
            "loaded": self._model is not None,
            "model": self.model_size,
            "device": self.device,
            "compute_type": self.compute_type,
            "status": "ready" if self._model is not None else "available",
            "message": (
                f"Faster-Whisper ({self.model_size}, {self.device}/{self.compute_type}) is loaded and ready."
                if self._model is not None
                else f"Faster-Whisper ({self.model_size}) is installed and will load on first transcription."
            ),
            "setup_instructions": [],
        }

    def _ensure_model(self):
        if self._model is not None:
            return self._model
        with self._load_lock:
            if self._model is not None:
                return self._model
            if not self.is_package_installed():
                raise WhisperUnavailableError(
                    "faster-whisper is not installed. Run: pip install faster-whisper"
                )
            try:
                from faster_whisper import WhisperModel
                logger.info(
                    "Loading Faster-Whisper model '%s' on %s (%s)...",
                    self.model_size,
                    self.device,
                    self.compute_type,
                )
                self._model = WhisperModel(
                    self.model_size,
                    device=self.device,
                    compute_type=self.compute_type,
                    cpu_threads=max(2, (os.cpu_count() or 4) // 2),
                )
                self._load_error = None
                logger.info("Faster-Whisper model loaded successfully.")
                return self._model
            except Exception as exc:
                self._load_error = str(exc)
                logger.exception("Failed to load Faster-Whisper model")
                raise WhisperUnavailableError(
                    f"Failed to load Faster-Whisper '{self.model_size}': {exc}"
                ) from exc

    def _transcribe_sync(self, audio_path: str, language: Optional[str] = None) -> Dict[str, Any]:
        model = self._ensure_model()
        t0 = time.perf_counter()
        with self._transcribe_lock:
            segments_iter, info = model.transcribe(
                audio_path,
                language=language or self.language or None,
                beam_size=self.beam_size,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 500},
                condition_on_previous_text=False,
            )
            segments = []
            text_parts = []
            for seg in segments_iter:
                cleaned = seg.text.strip()
                if cleaned:
                    text_parts.append(cleaned)
                    segments.append(
                        {
                            "start": round(float(seg.start), 2),
                            "end": round(float(seg.end), 2),
                            "text": cleaned,
                        }
                    )
        elapsed = round(time.perf_counter() - t0, 2)
        return {
            "text": " ".join(text_parts).strip(),
            "language": getattr(info, "language", self.language),
            "language_probability": round(float(getattr(info, "language_probability", 0.0)), 3),
            "duration_seconds": round(float(getattr(info, "duration", 0.0)), 2),
            "processing_seconds": elapsed,
            "segments": segments,
            "model": self.model_size,
            "mode": "completed_recording",
        }

    async def transcribe_bytes(
        self,
        audio_bytes: bytes,
        filename: str = "recording.webm",
        language: Optional[str] = None,
    ) -> Dict[str, Any]:
        if not audio_bytes or len(audio_bytes) < 500:
            raise WhisperUnavailableError(
                "Recorded audio is too short or empty. Please speak clearly and try again."
            )

        suffix = Path(filename).suffix.lower() or ".webm"
        if suffix not in {".webm", ".wav", ".mp3", ".m4a", ".ogg", ".opus", ".flac"}:
            suffix = ".webm"

        tmp_file = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
        try:
            tmp_file.write(audio_bytes)
            tmp_file.flush()
            tmp_file.close()
            return await asyncio.to_thread(self._transcribe_sync, tmp_file.name, language)
        except WhisperUnavailableError:
            raise
        except Exception as exc:
            logger.exception("Whisper transcription failed")
            raise WhisperUnavailableError(f"Audio transcription failed: {exc}") from exc
        finally:
            try:
                if os.path.exists(tmp_file.name):
                    os.remove(tmp_file.name)
            except OSError:
                pass


whisper_service = WhisperService()
