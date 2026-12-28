"""Optional Silero VAD integration.

Note: In the browser, client-side Web Audio API energy/silence detection provides
responsive pause detection and avoids sending dead silence. This server-side
module enables optional Silero VAD verification when ENABLE_SILERO_VAD=true.
"""
import importlib.util
import logging
from typing import Any, Dict

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


class VADService:
    def __init__(self) -> None:
        self.enabled = settings.ENABLE_SILERO_VAD
        self.threshold = settings.VAD_THRESHOLD
        self._model = None

    def is_installed(self) -> bool:
        return (
            importlib.util.find_spec("silero_vad") is not None
            and importlib.util.find_spec("torch") is not None
        )

    def check_status(self) -> Dict[str, Any]:
        installed = self.is_installed()
        return {
            "service": "silero_vad",
            "enabled": self.enabled,
            "installed": installed,
            "status": (
                "ready"
                if (self.enabled and installed)
                else ("optional_disabled" if not self.enabled else "not_installed")
            ),
            "message": (
                "Silero VAD is active."
                if (self.enabled and installed)
                else "Silero VAD is optional; Faster-Whisper built-in VAD + browser silence detection are active."
            ),
            "setup_instructions": (
                []
                if installed
                else ["Optional: pip install silero-vad and set ENABLE_SILERO_VAD=true in backend/.env"]
            ),
        }


vad_service = VADService()
