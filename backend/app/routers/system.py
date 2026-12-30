"""System diagnostics, LLM provider switching, and Voice Engine endpoints (Kokoro TTS & Faster-Whisper STT)."""
from pathlib import Path
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.config import get_settings
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services.gemma_service import OllamaUnavailableError, gemma_service
from app.services.kokoro_service import KokoroUnavailableError, kokoro_service
from app.services.vad_service import vad_service
from app.services.whisper_service import WhisperUnavailableError, whisper_service

router = APIRouter(tags=["System & Voice"])
settings = get_settings()


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2500)
    voice: Optional[str] = None
    speed: Optional[float] = Field(default=None, ge=0.7, le=1.4)


class LLMConfigUpdate(BaseModel):
    provider: Optional[Literal["ollama", "gemini", "openrouter"]] = None
    ollama_base_url: Optional[str] = Field(default=None, max_length=300)
    ollama_model: Optional[str] = Field(default=None, max_length=150)
    gemini_api_key: Optional[str] = Field(default=None, max_length=300)
    gemini_model: Optional[str] = Field(default=None, max_length=150)
    clear_gemini_key: bool = False
    openrouter_api_key: Optional[str] = Field(default=None, max_length=300)
    openrouter_model: Optional[str] = Field(default=None, max_length=200)
    clear_openrouter_key: bool = False


@router.get("/api/system/status")
async def system_status():
    """Return live health & availability of active LLM provider and local voice services."""
    llm_status = await gemma_service.check_status()
    whisper_status = whisper_service.check_status()
    kokoro_status = kokoro_service.check_status()
    vad_status = vad_service.check_status()

    all_core_ready = (
        llm_status["status"] == "ready"
        and whisper_status["installed"]
        and kokoro_status["installed"]
    )
    return {
        "all_core_ready": all_core_ready,
        "local_only": gemma_service.provider == "ollama",
        "active_provider": gemma_service.provider,
        "active_model": gemma_service.model,
        "active_provider_label": gemma_service.provider_label,
        "services": {
            "ollama": llm_status,  # kept under key 'ollama' for compatibility with UI badges
            "llm": llm_status,
            "whisper": whisper_status,
            "kokoro": kokoro_status,
            "vad": vad_status,
        },
        "config": {
            "llm_provider": gemma_service.provider,
            "ollama_model": gemma_service.ollama_model,
            "active_model": gemma_service.model,
            "whisper_model": settings.WHISPER_MODEL,
            "whisper_device": settings.WHISPER_DEVICE,
            "kokoro_voice": settings.KOKORO_VOICE,
            "kokoro_device": settings.KOKORO_DEVICE,
        },
    }


@router.get("/api/system/llm-config")
async def get_llm_config(current_user: User = Depends(get_current_user)):
    """Get active LLM provider configuration (API keys masked) + available local Ollama models."""
    ollama_info = await gemma_service.list_ollama_models()
    cfg = gemma_service.get_public_config()
    cfg["ollama_reachable"] = ollama_info["reachable"]
    cfg["ollama_available_models"] = ollama_info["models"]
    return cfg


@router.put("/api/system/llm-config")
async def update_llm_config(
    payload: LLMConfigUpdate,
    current_user: User = Depends(get_current_user),
):
    """Switch active LLM provider between Ollama, Gemini API, and OpenRouter API."""
    try:
        updated = gemma_service.update_config(
            provider=payload.provider,
            ollama_base_url=payload.ollama_base_url,
            ollama_model=payload.ollama_model,
            gemini_api_key=payload.gemini_api_key,
            gemini_model=payload.gemini_model,
            clear_gemini_key=payload.clear_gemini_key,
            openrouter_api_key=payload.openrouter_api_key,
            openrouter_model=payload.openrouter_model,
            clear_openrouter_key=payload.clear_openrouter_key,
        )
        ollama_info = await gemma_service.list_ollama_models()
        updated["ollama_reachable"] = ollama_info["reachable"]
        updated["ollama_available_models"] = ollama_info["models"]
        return updated
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/api/system/llm-config/test")
async def test_llm_config(
    payload: LLMConfigUpdate,
    current_user: User = Depends(get_current_user),
):
    """Run a quick live test request against the selected provider/key/model."""
    try:
        result = await gemma_service.test_connection(
            provider=payload.provider,
            ollama_base_url=payload.ollama_base_url,
            ollama_model=payload.ollama_model,
            gemini_api_key=payload.gemini_api_key,
            gemini_model=payload.gemini_model,
            openrouter_api_key=payload.openrouter_api_key,
            openrouter_model=payload.openrouter_model,
        )
        return result
    except OllamaUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"message": str(exc), "setup_instructions": exc.setup_instructions},
        ) from exc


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


@router.post("/api/voice/verify")
async def verify_voice_check(
    file: UploadFile = File(...),
    expected_text: str = Form(...),
    language: Optional[str] = Form(default=None),
    current_user: User = Depends(get_current_user),
):
    """Verify candidate microphone clarity by transcribing a spoken phrase and comparing it."""
    import difflib
    import re

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="No audio data received.")
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Audio recording exceeds 15 MB limit.")

    expected_clean = expected_text.strip()
    if not expected_clean:
        raise HTTPException(status_code=400, detail="expected_text is required.")

    try:
        result = await whisper_service.transcribe_bytes(
            audio_bytes=content,
            filename=file.filename or "voice_check.webm",
            language=language or settings.WHISPER_LANGUAGE,
        )
    except WhisperUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "message": str(exc),
                "setup_instructions": whisper_service.check_status().get("setup_instructions", []),
            },
        ) from exc

    transcript = (result.get("text") or "").strip()

    def _norm_words(s: str) -> list:
        cleaned = re.sub(r"[^a-z0-9\s]", " ", s.lower())
        return [w for w in cleaned.split() if w]

    exp_words = _norm_words(expected_clean)
    got_words = _norm_words(transcript)

    if not got_words:
        return {
            "verified": False,
            "match_score": 0.0,
            "transcript": transcript,
            "expected_text": expected_clean,
            "missing_words": exp_words,
            "duration_seconds": result.get("duration_seconds", 0),
            "processing_seconds": result.get("processing_seconds", 0),
            "message": "No clear speech was detected. Check that your microphone isn't muted and try again.",
        }

    # Combine sequence similarity and word-level overlap (with small phonetic tolerance)
    seq_ratio = difflib.SequenceMatcher(None, " ".join(exp_words), " ".join(got_words)).ratio()
    matched = 0
    missing_words = []
    for ew in exp_words:
        if any(difflib.SequenceMatcher(None, ew, gw).ratio() >= 0.72 for gw in got_words):
            matched += 1
        else:
            missing_words.append(ew)

    word_ratio = matched / max(1, len(exp_words))
    match_score = round((word_ratio * 0.65 + seq_ratio * 0.35) * 100, 1)
    verified = match_score >= 65.0

    if verified:
        msg = f"Voice verified! Your microphone is clear and working well ({match_score:.0f}% match)."
    elif match_score >= 35.0:
        msg = f"Audio was detected, but only {match_score:.0f}% of the phrase matched. Move closer to your mic or reduce background noise and retry."
    else:
        msg = f"Speech was unclear ({match_score:.0f}% match). Please check your selected microphone and repeat the phrase clearly."

    return {
        "verified": verified,
        "match_score": match_score,
        "transcript": transcript,
        "expected_text": expected_clean,
        "missing_words": missing_words,
        "duration_seconds": result.get("duration_seconds", 0),
        "processing_seconds": result.get("processing_seconds", 0),
        "message": msg,
    }
