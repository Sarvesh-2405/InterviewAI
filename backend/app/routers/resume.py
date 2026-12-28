"""Resume upload, PyMuPDF extraction, Gemma structured parsing, and management."""
import uuid
from pathlib import Path
from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models.resume import Resume
from app.models.user import User
from app.schemas.resume import ResumeConfirmRequest, ResumeOut, ResumeSummaryOut
from app.services.auth_service import get_current_user
from app.services.gemma_service import OllamaUnavailableError, gemma_service
from app.services.resume_parser import (
    ResumeExtractionError,
    collect_resume_topics,
    extract_resume_email_hint,
    extract_text_from_pdf,
    normalize_parsed_resume,
)
from app.utils.prompts import resume_extraction_prompt

router = APIRouter(prefix="/api/resumes", tags=["Resumes"])
settings = get_settings()


@router.post("/upload", response_model=ResumeOut, status_code=status.HTTP_201_CREATED)
async def upload_resume(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF resume files are supported.",
        )

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if not content:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )

    safe_name = f"{current_user.id}_{uuid.uuid4().hex[:12]}.pdf"
    file_path = settings.upload_path / safe_name
    file_path.write_bytes(content)

    # 1. Extract text locally using PyMuPDF
    try:
        raw_text = extract_text_from_pdf(file_path)
    except ResumeExtractionError as exc:
        if file_path.exists():
            file_path.unlink(missing_ok=True)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    # 2. Structure extracted text using local Gemma 3:4B via Ollama
    parsed_data = None
    parse_status = "extracted"
    parse_error = None
    try:
        prompt = resume_extraction_prompt(raw_text)
        raw_json, _ = await gemma_service.generate_json(
            prompt=prompt,
            temperature=0.1,
            num_predict=1800,
            max_attempts=2,
        )
        if raw_json:
            parsed_data = normalize_parsed_resume(raw_json)
            if not parsed_data.get("email"):
                parsed_data["email"] = extract_resume_email_hint(raw_text)
            parse_status = "parsed"
        else:
            parse_status = "error"
            parse_error = "Gemma could not produce valid JSON for this resume. You can retry parsing or fill in the details manually."
            parsed_data = normalize_parsed_resume({"email": extract_resume_email_hint(raw_text)})
    except OllamaUnavailableError as exc:
        parse_status = "error"
        parse_error = str(exc)
        parsed_data = normalize_parsed_resume({"email": extract_resume_email_hint(raw_text)})

    resume = Resume(
        user_id=current_user.id,
        filename=Path(file.filename).name,
        file_path=str(file_path),
        file_size_bytes=len(content),
        raw_text=raw_text,
        parsed_data=parsed_data,
        is_confirmed=False,
        parse_status=parse_status,
        parse_error=parse_error,
    )
    db.add(resume)
    db.commit()
    db.refresh(resume)
    return ResumeOut.model_validate(resume)


@router.post("/{resume_id}/reparse", response_model=ResumeOut)
async def reparse_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")

    try:
        prompt = resume_extraction_prompt(resume.raw_text)
        raw_json, _ = await gemma_service.generate_json(
            prompt=prompt,
            temperature=0.1,
            num_predict=1800,
            max_attempts=2,
        )
        if not raw_json:
            raise HTTPException(
                status_code=502,
                detail="Gemma returned invalid JSON while parsing the resume. Please try again.",
            )
        parsed = normalize_parsed_resume(raw_json)
        if not parsed.get("email"):
            parsed["email"] = extract_resume_email_hint(resume.raw_text)
        resume.parsed_data = parsed
        resume.parse_status = "parsed"
        resume.parse_error = None
        resume.is_confirmed = False
        db.commit()
        db.refresh(resume)
        return ResumeOut.model_validate(resume)
    except OllamaUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": str(exc), "setup_instructions": exc.setup_instructions},
        ) from exc


@router.get("", response_model=List[ResumeSummaryOut])
def list_resumes(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resumes = (
        db.query(Resume)
        .filter(Resume.user_id == current_user.id)
        .order_by(Resume.created_at.desc())
        .all()
    )
    return [ResumeSummaryOut.model_validate(r) for r in resumes]


@router.get("/{resume_id}", response_model=ResumeOut)
def get_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    return ResumeOut.model_validate(resume)


@router.get("/{resume_id}/topics")
def get_resume_topics(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")
    return {"topics": collect_resume_topics(resume.parsed_data or {})}


@router.put("/{resume_id}/confirm", response_model=ResumeOut)
def confirm_resume(
    resume_id: int,
    payload: ResumeConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")

    resume.parsed_data = normalize_parsed_resume(payload.parsed_data)
    resume.is_confirmed = payload.is_confirmed
    resume.parse_status = "parsed"
    resume.parse_error = None
    db.commit()
    db.refresh(resume)
    return ResumeOut.model_validate(resume)


@router.delete("/{resume_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_resume(
    resume_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Resume not found.")

    fp = Path(resume.file_path)
    if fp.exists():
        fp.unlink(missing_ok=True)
    db.delete(resume)
    db.commit()
    return None
