"""Resume schemas."""
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field


class EducationItem(BaseModel):
    institution: str = ""
    degree: str = ""
    field: str = ""
    year: str = ""
    gpa: str = ""


class ProjectItem(BaseModel):
    name: str = ""
    description: str = ""
    technologies: List[str] = Field(default_factory=list)
    highlights: List[str] = Field(default_factory=list)


class ExperienceItem(BaseModel):
    company: str = ""
    role: str = ""
    duration: str = ""
    highlights: List[str] = Field(default_factory=list)


class ParsedResumeData(BaseModel):
    candidate_name: str = ""
    email: str = ""
    phone: str = ""
    summary: str = ""
    education: List[EducationItem] = Field(default_factory=list)
    technical_skills: List[str] = Field(default_factory=list)
    programming_languages: List[str] = Field(default_factory=list)
    frameworks: List[str] = Field(default_factory=list)
    databases: List[str] = Field(default_factory=list)
    tools: List[str] = Field(default_factory=list)
    projects: List[ProjectItem] = Field(default_factory=list)
    work_experience: List[ExperienceItem] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)


class ResumeConfirmRequest(BaseModel):
    parsed_data: Dict[str, Any]
    is_confirmed: bool = True


class ResumeSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    filename: str
    file_size_bytes: int
    is_confirmed: bool
    parse_status: str
    parse_error: Optional[str] = None
    parsed_data: Optional[Dict[str, Any]] = None
    created_at: datetime
    updated_at: datetime


class ResumeOut(ResumeSummaryOut):
    raw_text: str
