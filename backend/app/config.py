"""Application configuration loaded from environment variables."""
from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BASE_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "InterviewAI"
    APP_ENV: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "interviewai-dev-secret-change-in-production-32bytes"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10080  # 7 days

    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Database (SQLite by default, compatible with PostgreSQL)
    DATABASE_URL: str = f"sqlite:///{(BASE_DIR / 'interviewai.db').as_posix()}"

    # Uploads
    UPLOAD_DIR: str = str(BASE_DIR / "uploads")
    AUDIO_CACHE_DIR: str = str(BASE_DIR / "audio_cache")
    MAX_UPLOAD_SIZE_MB: int = 10

    # LLM Provider: ollama (default local) | gemini | openrouter
    LLM_PROVIDER: str = "ollama"

    # Ollama / Gemma
    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_MODEL: str = "gemma3:4b"
    OLLAMA_TIMEOUT_SECONDS: int = 120
    OLLAMA_NUM_CTX: int = 4096

    # Optional Google Gemini Free Tier API
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-2.5-flash"

    # Optional OpenRouter API
    OPENROUTER_API_KEY: str = ""
    OPENROUTER_MODEL: str = "google/gemma-3-4b-it:free"
    OPENROUTER_SITE_URL: str = "http://localhost:5173"
    OPENROUTER_APP_NAME: str = "InterviewAI"

    # Runtime persisted LLM override file (gitignored)
    LLM_SETTINGS_FILE: str = str(BASE_DIR / "llm_settings.json")

    # Faster-Whisper (CPU int8 preserves VRAM for Gemma 3:4B)
    WHISPER_MODEL: str = "small"
    WHISPER_DEVICE: str = "cpu"
    WHISPER_COMPUTE_TYPE: str = "int8"
    WHISPER_LANGUAGE: str = "en"
    WHISPER_BEAM_SIZE: int = 3

    # Kokoro 82M TTS (CPU preserves VRAM for Gemma 3:4B)
    KOKORO_LANG_CODE: str = "a"
    KOKORO_VOICE: str = "af_heart"
    KOKORO_DEVICE: str = "cpu"
    KOKORO_SPEED: float = 1.0
    KOKORO_MODEL_PATH: str = str(BASE_DIR / "models" / "kokoro-v1.0.onnx")
    KOKORO_VOICES_PATH: str = str(BASE_DIR / "models" / "voices-v1.0.bin")

    # Optional Silero VAD
    ENABLE_SILERO_VAD: bool = False
    VAD_THRESHOLD: float = 0.5

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        p = Path(self.UPLOAD_DIR)
        if not p.is_absolute():
            p = BASE_DIR / p
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def audio_cache_path(self) -> Path:
        p = Path(self.AUDIO_CACHE_DIR)
        if not p.is_absolute():
            p = BASE_DIR / p
        p.mkdir(parents=True, exist_ok=True)
        return p


@lru_cache
def get_settings() -> Settings:
    return Settings()
