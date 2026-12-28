"""Local Text-to-Speech service using Kokoro 82M.

Supports two backends cleanly:
1. `kokoro-onnx` (recommended on Python 3.13+, runs on CPU via ONNX Runtime with bundled espeakng-loader)
2. `kokoro` (PyTorch KPipeline, for Python 3.10-3.12)

Optimized for RTX 3050 4GB + 16GB RAM laptops:
- Runs on CPU by default so VRAM stays available for Gemma 3:4B.
- Lazy-loads once and reuses the pipeline.
- Caches synthesized WAV files on disk by (text, voice, speed) hash for instant replay.
"""
import asyncio
import hashlib
import importlib
import importlib.util
import logging
import threading
from pathlib import Path
from typing import Any, Dict, Optional

import numpy as np

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

SAMPLE_RATE = 24000


class KokoroUnavailableError(RuntimeError):
    """Raised when Kokoro 82M is not installed or fails to synthesize audio."""


class KokoroService:
    def __init__(self) -> None:
        self.lang_code = settings.KOKORO_LANG_CODE
        self.voice = settings.KOKORO_VOICE
        self.device = settings.KOKORO_DEVICE
        self.speed = settings.KOKORO_SPEED
        self.model_path = Path(settings.KOKORO_MODEL_PATH)
        self.voices_path = Path(settings.KOKORO_VOICES_PATH)
        self.cache_dir = settings.audio_cache_path
        self._backend: Optional[str] = None  # "onnx" | "torch"
        self._engine = None
        self._load_lock = threading.Lock()
        self._synth_lock = threading.Lock()
        self._load_error: Optional[str] = None

    def _detect_backend(self) -> Optional[str]:
        if importlib.util.find_spec("soundfile") is None:
            return None
        if importlib.util.find_spec("kokoro_onnx") is not None:
            return "onnx"
        if importlib.util.find_spec("kokoro") is not None:
            return "torch"
        return None

    def _onnx_files_present(self) -> bool:
        return self.model_path.exists() and self.voices_path.exists()

    def is_package_installed(self) -> bool:
        return self._detect_backend() is not None

    def check_status(self) -> Dict[str, Any]:
        backend = self._detect_backend()
        if not backend:
            return {
                "service": "kokoro_tts",
                "installed": False,
                "loaded": False,
                "backend": None,
                "voice": self.voice,
                "device": self.device,
                "status": "not_installed",
                "message": "Kokoro 82M TTS is not installed yet.",
                "setup_instructions": [
                    "Python 3.13+: pip install kokoro-onnx soundfile",
                    "Python 3.10-3.12 alternative: pip install kokoro soundfile",
                ],
            }

        if backend == "onnx" and not self._onnx_files_present():
            missing = []
            if not self.model_path.exists():
                missing.append(str(self.model_path.name))
            if not self.voices_path.exists():
                missing.append(str(self.voices_path.name))
            return {
                "service": "kokoro_tts",
                "installed": True,
                "loaded": False,
                "backend": "kokoro-onnx",
                "voice": self.voice,
                "device": self.device,
                "status": "model_missing",
                "message": f"kokoro-onnx is installed, but model files are missing: {', '.join(missing)}.",
                "setup_instructions": [
                    "Download kokoro-v1.0.onnx and voices-v1.0.bin from https://github.com/thewh1teagle/kokoro-onnx/releases",
                    f"Place them inside: {self.model_path.parent}",
                    "Or set KOKORO_MODEL_PATH and KOKORO_VOICES_PATH in backend/.env.",
                ],
            }

        if self._load_error:
            return {
                "service": "kokoro_tts",
                "installed": True,
                "loaded": False,
                "backend": backend,
                "voice": self.voice,
                "device": self.device,
                "status": "error",
                "message": f"Kokoro failed to initialize: {self._load_error}",
                "setup_instructions": [
                    "Verify model files are valid and KOKORO_VOICE matches a supported voice (e.g. af_heart, af_sarah, am_adam).",
                ],
            }

        return {
            "service": "kokoro_tts",
            "installed": True,
            "loaded": self._engine is not None,
            "backend": "kokoro-onnx" if backend == "onnx" else "kokoro-torch",
            "voice": self.voice,
            "device": self.device,
            "status": "ready" if self._engine is not None else "available",
            "message": (
                f"Kokoro 82M ({backend}, {self.voice}, {self.device}) is loaded and ready."
                if self._engine is not None
                else f"Kokoro 82M ({backend}, {self.voice}) is ready and will load on first speech synthesis."
            ),
            "setup_instructions": [],
        }

    def _ensure_engine(self):
        if self._engine is not None:
            return self._backend, self._engine
        with self._load_lock:
            if self._engine is not None:
                return self._backend, self._engine

            backend = self._detect_backend()
            if not backend:
                raise KokoroUnavailableError(
                    "Kokoro TTS is not installed. Run: pip install kokoro-onnx soundfile"
                )

            try:
                if backend == "onnx":
                    if not self._onnx_files_present():
                        raise KokoroUnavailableError(
                            f"Kokoro ONNX model files missing in {self.model_path.parent}. "
                            "Download kokoro-v1.0.onnx and voices-v1.0.bin from "
                            "https://github.com/thewh1teagle/kokoro-onnx/releases"
                        )
                    from kokoro_onnx import Kokoro

                    logger.info("Loading Kokoro 82M ONNX model from %s...", self.model_path)
                    self._engine = Kokoro(str(self.model_path), str(self.voices_path))
                    self._backend = "onnx"
                else:
                    kokoro_mod = importlib.import_module("kokoro")
                    kpipeline_cls = getattr(kokoro_mod, "KPipeline")

                    logger.info(
                        "Loading Kokoro 82M PyTorch pipeline (lang=%s, device=%s)...",
                        self.lang_code,
                        self.device,
                    )
                    self._engine = kpipeline_cls(lang_code=self.lang_code, device=self.device)
                    self._backend = "torch"

                self._load_error = None
                logger.info("Kokoro 82M (%s) loaded successfully.", self._backend)
                return self._backend, self._engine
            except KokoroUnavailableError:
                raise
            except Exception as exc:
                self._load_error = str(exc)
                logger.exception("Failed to initialize Kokoro")
                raise KokoroUnavailableError(f"Failed to initialize Kokoro 82M: {exc}") from exc

    def _cache_key(self, text: str, voice: str, speed: float) -> str:
        raw = f"{self.lang_code}|{voice}|{speed:.2f}|{text.strip()}".encode("utf-8")
        return hashlib.sha256(raw).hexdigest()[:24]

    def _synthesize_sync(self, text: str, voice: str, speed: float) -> Path:
        import soundfile as sf

        clean_text = text.strip()
        if not clean_text:
            raise KokoroUnavailableError("Cannot synthesize empty text.")

        key = self._cache_key(clean_text, voice, speed)
        out_path = self.cache_dir / f"tts_{key}.wav"
        if out_path.exists() and out_path.stat().st_size > 100:
            return out_path

        backend, engine = self._ensure_engine()
        sample_rate = SAMPLE_RATE

        with self._synth_lock:
            if backend == "onnx":
                lang = "en-us" if self.lang_code == "a" else "en-gb" if self.lang_code == "b" else "en-us"
                samples, sample_rate = engine.create(
                    clean_text,
                    voice=voice,
                    speed=speed,
                    lang=lang,
                )
                full_audio = np.asarray(samples, dtype=np.float32)
            else:
                audio_chunks = []
                generator = engine(clean_text, voice=voice, speed=speed, split_pattern=r"\n+")
                for _graphemes, _phonemes, audio in generator:
                    if audio is not None:
                        arr = audio.detach().cpu().numpy() if hasattr(audio, "detach") else np.asarray(audio)
                        if arr.size > 0:
                            audio_chunks.append(arr.astype(np.float32))
                if not audio_chunks:
                    raise KokoroUnavailableError("Kokoro produced no audio output for the provided text.")
                full_audio = np.concatenate(audio_chunks, axis=0)

        tmp_path = out_path.with_suffix(".tmp.wav")
        sf.write(str(tmp_path), full_audio, int(sample_rate), format="WAV")
        tmp_path.replace(out_path)
        return out_path

    async def synthesize(
        self,
        text: str,
        voice: Optional[str] = None,
        speed: Optional[float] = None,
    ) -> Dict[str, Any]:
        selected_voice = voice or self.voice
        selected_speed = speed if speed is not None else self.speed
        try:
            audio_path = await asyncio.to_thread(
                self._synthesize_sync, text, selected_voice, selected_speed
            )
            return {
                "filename": audio_path.name,
                "path": str(audio_path),
                "url": f"/api/voice/audio/{audio_path.name}",
                "voice": selected_voice,
                "sample_rate": SAMPLE_RATE,
            }
        except KokoroUnavailableError:
            raise
        except Exception as exc:
            logger.exception("Kokoro synthesis failed")
            raise KokoroUnavailableError(f"TTS synthesis failed: {exc}") from exc


kokoro_service = KokoroService()
