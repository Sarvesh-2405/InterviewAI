"""Evaluation schemas."""
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field


class EvaluationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    question_id: int
    interview_id: int
    score: float = Field(..., ge=0, le=10)
    correctness: float = Field(..., ge=0, le=10)
    relevance: float = Field(..., ge=0, le=10)
    conceptual_understanding: float = Field(default=0.0, ge=0, le=10)
    completeness: float = Field(..., ge=0, le=10)
    clarity: float = Field(..., ge=0, le=10)
    strengths: List[str] = Field(default_factory=list)
    missing_points: List[str] = Field(default_factory=list)
    feedback: str
    ideal_answer: str
    follow_up_question: Optional[str] = None
    answer_quality: Optional[str] = None
    created_at: datetime
