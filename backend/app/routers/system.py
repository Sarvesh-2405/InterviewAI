"""System diagnostics (local AI health) and Voice Engine endpoints (Kokoro TTS & Faster-Whisper STT)."""
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.config import get_settings
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services.gemma_service import gemma_service
from app.services.kokoro_service import KokoroUnavailableError, kokoro_service
from app.services.vad_service import vad_service
from app.services.whisper_service import WhisperUnavailableError, whisper_service

router = APIRouter(tags=["System & Voice"])
settings = get_settings()


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2500)
    voice: Optional[str] = None
    speed: Optional[float] = Field(default=None, ge=0.7, le=1.4)


@router.get("/api/system/status")
async def system_status():
    """Return live health & availability of all local AI services."""
    ollama_status = await gemma_service.check_status()
    whisper_status = whisper_service.check_status()
    kokoro_status = kokoro_service.check_status()
    vad_status = vad_service.check_status()

    all_core_ready = (
        ollama_status["status"] == "ready"
        and whisper_status["installed"]
        and kokoro_status["installed"]
    )
    return {
        "all_core_ready": all_core_ready,
        "local_only": True,
        "services": {
            "ollama": ollama_status,
            "whisper": whisper_status,
            "kokoro": kokoro_status,
            "vad": vad_status,
        },
        "config": {
            "ollama_model": settings.OLLAMA_MODEL,
            "whisper_model": settings.WHISPER_MODEL,
            "whisper_device": settings.WHISPER_DEVICE,
            "kokoro_voice": settings.KOKORO_VOICE,
            "kokoro_device": settings.KOKORO_DEVICE,
        },
    }


@router.post("/api/voice/synthesize")
async def synthesize_speech(
    payload: SynthesizeRequest,
    current_user: User = Depends(get_current_user),
):
    try:
        result = await kokoro_service.synthesize(
            text=payload.text,
            voice=payload.voice,
            speed=payload.speed,
        )
        return result
    except KokoroUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "message": str(exc),
                "setup_instructions": kokoro_service.check_status().get("setup_instructions", []),
            },
        ) from exc


@router.get("/api/voice/audio/{filename}")
def get_synthesized_audio(filename: str):
    """Serve cached WAV files produced by Kokoro TTS."""
    # Prevent path traversal
    safe_name = Path(filename).name
    if safe_name != filename or not safe_name.endswith(".wav"):
        raise HTTPException(status_code=400, detail="Invalid audio filename.")
    path = settings.audio_cache_path / safe_name
    if not path.exists():
        raise HTTPException(status_code=404, detail="Audio file not found.")
    return FileResponse(str(path), media_type="audio/wav", filename=safe_name)


@router.post("/api/voice/transcribe")
async def transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(default=None),
    current_user: User = Depends(get_current_user),
):
    """Transcribe a completed microphone recording locally using Faster-Whisper."""
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="No audio data received.")
    if len(content) > 25 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Audio recording exceeds 25 MB limit.")

    try:
        result = await whisper_service.transcribe_bytes(
            audio_bytes=content,
            filename=file.filename or "recording.webm",
            language=language or settings.WHISPER_LANGUAGE,
        )
        return result
    except WhisperUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "message": str(exc),
                "setup_instructions": whisper_service.check_status().get("setup_instructions", []),
            },
        ) from exc
