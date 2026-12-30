"""Interview, Question, AnswerEvaluation, and InterviewReport ORM models."""
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class Interview(Base):
    __tablename__ = "interviews"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    resume_id = Column(Integer, ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True, index=True)

    title = Column(String(200), nullable=False, default="Mock Interview")
    interview_type = Column(String(50), nullable=False)  # technical | project | hr | mixed
    difficulty = Column(String(30), nullable=False)  # beginner | intermediate | advanced
    total_questions = Column(Integer, nullable=False, default=5)
    mode = Column(String(20), nullable=False, default="voice")  # voice | text
    status = Column(String(30), nullable=False, default="created")  # created | in_progress | paused | completed | abandoned

    current_question_index = Column(Integer, default=0, nullable=False)
    elapsed_seconds = Column(Integer, default=0, nullable=False)
    overall_score = Column(Float, nullable=True)  # 0 - 100
    focus_topics = Column(JSON, nullable=True)
    covered_topics = Column(JSON, nullable=True)
    proctor_violations = Column(Integer, default=0, nullable=False)
    proctor_events = Column(JSON, nullable=True)

    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)

    user = relationship("User", back_populates="interviews")
    resume = relationship("Resume", back_populates="interviews")
    questions = relationship(
        "InterviewQuestion",
        back_populates="interview",
        cascade="all, delete-orphan",
        order_by="InterviewQuestion.question_number",
    )
    report = relationship(
        "InterviewReport",
        back_populates="interview",
        uselist=False,
        cascade="all, delete-orphan",
    )


class InterviewQuestion(Base):
    __tablename__ = "interview_questions"

    id = Column(Integer, primary_key=True, index=True)
    interview_id = Column(Integer, ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False, index=True)
    parent_question_id = Column(Integer, ForeignKey("interview_questions.id", ondelete="SET NULL"), nullable=True)

    question_number = Column(Integer, nullable=False)
    question_text = Column(Text, nullable=False)
    topic = Column(String(120), nullable=True)
    category = Column(String(50), nullable=True)  # technical | project | hr | follow_up | clarification
    is_follow_up = Column(Boolean, default=False, nullable=False)
    difficulty = Column(String(30), nullable=True)

    candidate_answer = Column(Text, nullable=True)
    original_transcript = Column(Text, nullable=True)
    answer_duration_seconds = Column(Integer, nullable=True)
    is_skipped = Column(Boolean, default=False, nullable=False)

    audio_url = Column(String(500), nullable=True)
    asked_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    answered_at = Column(DateTime(timezone=True), nullable=True)

    interview = relationship("Interview", back_populates="questions")
    evaluation = relationship(
        "AnswerEvaluation",
        back_populates="question",
        uselist=False,
        cascade="all, delete-orphan",
    )


class AnswerEvaluation(Base):
    __tablename__ = "answer_evaluations"

    id = Column(Integer, primary_key=True, index=True)
    question_id = Column(Integer, ForeignKey("interview_questions.id", ondelete="CASCADE"), unique=True, nullable=False)
    interview_id = Column(Integer, ForeignKey("interviews.id", ondelete="CASCADE"), nullable=False, index=True)

    score = Column(Float, nullable=False)  # 0 - 10
    correctness = Column(Float, nullable=False)  # 0 - 10
    relevance = Column(Float, nullable=False)  # 0 - 10
    conceptual_understanding = Column(Float, nullable=False, default=0.0)  # 0 - 10
    completeness = Column(Float, nullable=False)  # 0 - 10
    clarity = Column(Float, nullable=False)  # 0 - 10

    strengths = Column(JSON, nullable=False, default=list)
    missing_points = Column(JSON, nullable=False, default=list)
    feedback = Column(Text, nullable=False)
    ideal_answer = Column(Text, nullable=False)
    follow_up_question = Column(Text, nullable=True)
    answer_quality = Column(String(30), nullable=True)  # strong | partial | weak | unknown
    raw_llm_output = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    question = relationship("InterviewQuestion", back_populates="evaluation")


class InterviewReport(Base):
    __tablename__ = "interview_reports"

    id = Column(Integer, primary_key=True, index=True)
    interview_id = Column(Integer, ForeignKey("interviews.id", ondelete="CASCADE"), unique=True, nullable=False)

    overall_score = Column(Float, nullable=False)  # 0 - 100
    technical_score = Column(Float, nullable=False)  # 0 - 100
    communication_score = Column(Float, nullable=False)  # 0 - 100
    relevance_score = Column(Float, nullable=False)  # 0 - 100
    completeness_score = Column(Float, nullable=False)  # 0 - 100

    summary = Column(Text, nullable=False)
    strong_areas = Column(JSON, nullable=False, default=list)
    weak_areas = Column(JSON, nullable=False, default=list)
    topics_to_revise = Column(JSON, nullable=False, default=list)
    improvement_plan = Column(JSON, nullable=False, default=list)
    skill_breakdown = Column(JSON, nullable=False, default=list)
    disclaimer = Column(Text, nullable=False)

    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    interview = relationship("Interview", back_populates="report")
