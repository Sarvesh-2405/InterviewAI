"""PDF Resume text extraction using PyMuPDF (fitz)."""
import re
from pathlib import Path
from typing import Dict, Any

from app.utils.json_parser import ensure_str_list


class ResumeExtractionError(RuntimeError):
    """Raised when a resume PDF cannot be parsed."""


def extract_text_from_pdf(file_path: Path) -> str:
    """Extract clean, reading-order text from a PDF resume using PyMuPDF."""
    try:
        import pymupdf as pdf_lib
    except ImportError:
        try:
            import fitz as pdf_lib
        except ImportError as exc:
            raise ResumeExtractionError(
                "PyMuPDF is not installed. Run: pip install pymupdf"
            ) from exc

    if not file_path.exists():
        raise ResumeExtractionError("Uploaded resume file could not be found.")

    try:
        doc = pdf_lib.open(str(file_path))
    except Exception as exc:
        raise ResumeExtractionError(f"Could not open PDF file: {exc}") from exc

    try:
        if doc.is_encrypted:
            raise ResumeExtractionError("Encrypted/password-protected PDFs are not supported.")
        pages_text = []
        for page in doc:
            text = page.get_text("text", sort=True)
            if text and text.strip():
                pages_text.append(text.strip())
    finally:
        doc.close()

    full_text = "\n\n".join(pages_text)
    # Clean excessive blank lines while preserving section separation
    full_text = re.sub(r"[ \t]+\n", "\n", full_text)
    full_text = re.sub(r"\n{3,}", "\n\n", full_text)
    full_text = full_text.strip()

    if len(full_text) < 30:
        raise ResumeExtractionError(
            "Very little text could be extracted from this PDF. "
            "Please upload a text-based PDF rather than a scanned image."
        )
    return full_text


def normalize_parsed_resume(data: Dict[str, Any]) -> Dict[str, Any]:
    """Ensure parsed resume JSON conforms strictly to the expected structure."""
    def _clean_str(val: Any) -> str:
        return val.strip() if isinstance(val, str) else ""

    education = []
    for item in data.get("education") or []:
        if isinstance(item, dict):
            entry = {
                "institution": _clean_str(item.get("institution")),
                "degree": _clean_str(item.get("degree")),
                "field": _clean_str(item.get("field")),
                "year": _clean_str(str(item.get("year") or "")),
                "gpa": _clean_str(str(item.get("gpa") or "")),
            }
            if any(entry.values()):
                education.append(entry)

    projects = []
    for item in data.get("projects") or []:
        if isinstance(item, dict):
            entry = {
                "name": _clean_str(item.get("name")),
                "description": _clean_str(item.get("description")),
                "technologies": ensure_str_list(item.get("technologies"), 15),
                "highlights": ensure_str_list(item.get("highlights"), 8),
            }
            if entry["name"] or entry["description"]:
                projects.append(entry)

    work_experience = []
    for item in data.get("work_experience") or []:
        if isinstance(item, dict):
            entry = {
                "company": _clean_str(item.get("company")),
                "role": _clean_str(item.get("role")),
                "duration": _clean_str(item.get("duration")),
                "highlights": ensure_str_list(item.get("highlights"), 10),
            }
            if entry["company"] or entry["role"]:
                work_experience.append(entry)

    return {
        "candidate_name": _clean_str(data.get("candidate_name")),
        "email": _clean_str(data.get("email")),
        "phone": _clean_str(data.get("phone")),
        "summary": _clean_str(data.get("summary")),
        "education": education,
        "technical_skills": ensure_str_list(data.get("technical_skills"), 40),
        "programming_languages": ensure_str_list(data.get("programming_languages"), 25),
        "frameworks": ensure_str_list(data.get("frameworks"), 25),
        "databases": ensure_str_list(data.get("databases"), 15),
        "tools": ensure_str_list(data.get("tools"), 25),
        "projects": projects,
        "work_experience": work_experience,
        "certifications": ensure_str_list(data.get("certifications"), 20),
    }


def extract_resume_email_hint(raw_text: str) -> str:
    match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", raw_text)
    return match.group(0) if match else ""


def collect_resume_topics(parsed_data: Dict[str, Any]) -> list:
    """Return a deduplicated list of topics/skills/projects available for interviewing."""
    topics = []
    seen = set()
    for proj in parsed_data.get("projects") or []:
        name = (proj.get("name") or "").strip()
        if name and name.lower() not in seen:
            seen.add(name.lower())
            topics.append(name)
    for key in ("programming_languages", "frameworks", "databases", "technical_skills"):
        for item in parsed_data.get(key) or []:
            t = str(item).strip()
            if t and t.lower() not in seen:
                seen.add(t.lower())
                topics.append(t)
    return topics
