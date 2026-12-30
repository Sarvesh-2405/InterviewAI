"""Interview and question schemas."""
from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.evaluation import EvaluationOut

InterviewType = Literal["technical", "project", "hr", "mixed"]
DifficultyLevel = Literal["beginner", "intermediate", "advanced"]
InterviewMode = Literal["voice", "text"]
QuestionCount = Literal[5, 10, 15, 20]


class InterviewCreate(BaseModel):
    resume_id: int
    interview_type: InterviewType = "mixed"
    difficulty: DifficultyLevel = "intermediate"
    total_questions: QuestionCount = 5
    mode: InterviewMode = "voice"
    title: Optional[str] = Field(default=None, max_length=200)
    focus_topics: Optional[List[str]] = None


class InterviewQuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    interview_id: int
    parent_question_id: Optional[int] = None
    question_number: int
    question_text: str
    topic: Optional[str] = None
    category: Optional[str] = None
    is_follow_up: bool = False
    difficulty: Optional[str] = None
    candidate_answer: Optional[str] = None
    original_transcript: Optional[str] = None
    answer_duration_seconds: Optional[int] = None
    is_skipped: bool = False
    audio_url: Optional[str] = None
    asked_at: datetime
    answered_at: Optional[datetime] = None
    evaluation: Optional[EvaluationOut] = None


class InterviewSummaryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    resume_id: Optional[int] = None
    title: str
    interview_type: str
    difficulty: str
    total_questions: int
    mode: str
    status: str
    current_question_index: int
    elapsed_seconds: int
    overall_score: Optional[float] = None
    answered_count: int = 0
    proctor_violations: int = 0
    resume_filename: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    created_at: datetime


class InterviewOut(InterviewSummaryOut):
    focus_topics: Optional[List[str]] = None
    covered_topics: Optional[List[str]] = None
    proctor_events: Optional[List[dict]] = None
    questions: List[InterviewQuestionOut] = Field(default_factory=list)


class ProctorEventCreate(BaseModel):
    event_type: Literal[
        "tab_switch",
        "window_blur",
        "screen_share_stopped",
        "fullscreen_exit",
        "non_fullscreen_share",
    ]
    detail: Optional[str] = Field(default=None, max_length=300)
    elapsed_seconds: Optional[int] = Field(default=None, ge=0)


class SubmitAnswerRequest(BaseModel):
    question_id: int
    answer_text: str = Field(default="", max_length=15000)
    original_transcript: Optional[str] = Field(default=None, max_length=15000)
    answer_duration_seconds: Optional[int] = Field(default=None, ge=0)
    is_skipped: bool = False
    elapsed_seconds: Optional[int] = Field(default=None, ge=0)


class SubmitAnswerResponse(BaseModel):
    question: InterviewQuestionOut
    evaluation: EvaluationOut
    is_interview_complete: bool = False
    next_question_available: bool = True
    suggested_action: str = "next_topic"  # follow_up | clarification | next_topic | complete


class NextQuestionResponse(BaseModel):
    interview_status: str
    is_complete: bool
    question: Optional[InterviewQuestionOut] = None
    audio_error: Optional[str] = None


class InterviewStateUpdate(BaseModel):
    action: Literal["pause", "resume", "end"]
    elapsed_seconds: Optional[int] = Field(default=None, ge=0)
