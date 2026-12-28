"""Report and dashboard analytics schemas."""
from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.interview import InterviewQuestionOut, InterviewSummaryOut


class SkillScoreItem(BaseModel):
    skill: str
    score: float
    questions_count: int


class ImprovementStep(BaseModel):
    priority: str = "medium"  # high | medium | low
    topic: str
    action: str
    resource_hint: str = ""


class InterviewReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    interview_id: int
    overall_score: float
    technical_score: float
    communication_score: float
    relevance_score: float
    completeness_score: float
    summary: str
    strong_areas: List[str] = Field(default_factory=list)
    weak_areas: List[str] = Field(default_factory=list)
    topics_to_revise: List[str] = Field(default_factory=list)
    improvement_plan: List[Dict[str, Any]] = Field(default_factory=list)
    skill_breakdown: List[Dict[str, Any]] = Field(default_factory=list)
    disclaimer: str
    created_at: datetime
    interview: Optional[InterviewSummaryOut] = None
    questions: List[InterviewQuestionOut] = Field(default_factory=list)


class TrendPoint(BaseModel):
    date: str
    score: float
    interview_id: int
    title: str
    interview_type: str


class SkillStat(BaseModel):
    skill: str
    average_score: float
    count: int


class DashboardStatsOut(BaseModel):
    total_interviews: int
    completed_interviews: int
    in_progress_interviews: int
    average_score: Optional[float] = None
    highest_score: Optional[float] = None
    total_questions_answered: int
    total_practice_minutes: int
    resumes_count: int
    performance_trend: List[TrendPoint] = Field(default_factory=list)
    strongest_skills: List[SkillStat] = Field(default_factory=list)
    weakest_skills: List[SkillStat] = Field(default_factory=list)
    recent_interviews: List[InterviewSummaryOut] = Field(default_factory=list)
    score_by_type: List[Dict[str, Any]] = Field(default_factory=list)
