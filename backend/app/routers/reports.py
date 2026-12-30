"""Post-interview reports and user dashboard analytics."""
from collections import defaultdict
from datetime import datetime, timezone
from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models.interview import AnswerEvaluation, Interview, InterviewQuestion
from app.models.resume import Resume
from app.models.user import User
from app.schemas.interview import InterviewQuestionOut, InterviewSummaryOut
from app.schemas.report import DashboardStatsOut, InterviewReportOut, SkillStat, TrendPoint
from app.services.auth_service import get_current_user
from app.services.interview_manager import interview_manager

router = APIRouter(tags=["Reports & Analytics"])


def _summary(interview: Interview) -> InterviewSummaryOut:
    answered = sum(1 for q in interview.questions if q.answered_at is not None or q.is_skipped)
    return InterviewSummaryOut(
        id=interview.id,
        resume_id=interview.resume_id,
        title=interview.title,
        interview_type=interview.interview_type,
        difficulty=interview.difficulty,
        total_questions=interview.total_questions,
        mode=interview.mode,
        status=interview.status,
        current_question_index=interview.current_question_index,
        elapsed_seconds=interview.elapsed_seconds,
        overall_score=interview.overall_score,
        answered_count=answered,
        proctor_violations=interview.proctor_violations or 0,
        resume_filename=interview.resume.filename if interview.resume else None,
        started_at=interview.started_at,
        completed_at=interview.completed_at,
        created_at=interview.created_at,
    )


@router.post("/api/reports/interview/{interview_id}/generate", response_model=InterviewReportOut)
async def generate_interview_report(
    interview_id: int,
    force: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = (
        db.query(Interview)
        .options(
            joinedload(Interview.resume),
            joinedload(Interview.questions).joinedload(InterviewQuestion.evaluation),
        )
        .filter(Interview.id == interview_id, Interview.user_id == current_user.id)
        .first()
    )
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found.")

    try:
        report = await interview_manager.generate_report(db, interview, force=force)
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return InterviewReportOut(
        id=report.id,
        interview_id=report.interview_id,
        overall_score=report.overall_score,
        technical_score=report.technical_score,
        communication_score=report.communication_score,
        relevance_score=report.relevance_score,
        completeness_score=report.completeness_score,
        summary=report.summary,
        strong_areas=report.strong_areas or [],
        weak_areas=report.weak_areas or [],
        topics_to_revise=report.topics_to_revise or [],
        improvement_plan=report.improvement_plan or [],
        skill_breakdown=report.skill_breakdown or [],
        disclaimer=report.disclaimer,
        created_at=report.created_at,
        interview=_summary(interview),
        questions=[InterviewQuestionOut.model_validate(q) for q in interview.questions],
    )


@router.get("/api/reports/interview/{interview_id}", response_model=InterviewReportOut)
async def get_interview_report(
    interview_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = (
        db.query(Interview)
        .options(
            joinedload(Interview.resume),
            joinedload(Interview.questions).joinedload(InterviewQuestion.evaluation),
            joinedload(Interview.report),
        )
        .filter(Interview.id == interview_id, Interview.user_id == current_user.id)
        .first()
    )
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found.")

    report = interview.report
    if not report:
        try:
            report = await interview_manager.generate_report(db, interview)
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

    return InterviewReportOut(
        id=report.id,
        interview_id=report.interview_id,
        overall_score=report.overall_score,
        technical_score=report.technical_score,
        communication_score=report.communication_score,
        relevance_score=report.relevance_score,
        completeness_score=report.completeness_score,
        summary=report.summary,
        strong_areas=report.strong_areas or [],
        weak_areas=report.weak_areas or [],
        topics_to_revise=report.topics_to_revise or [],
        improvement_plan=report.improvement_plan or [],
        skill_breakdown=report.skill_breakdown or [],
        disclaimer=report.disclaimer,
        created_at=report.created_at,
        interview=_summary(interview),
        questions=[InterviewQuestionOut.model_validate(q) for q in interview.questions],
    )


@router.get("/api/dashboard/stats", response_model=DashboardStatsOut)
def get_dashboard_stats(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interviews = (
        db.query(Interview)
        .options(
            joinedload(Interview.resume),
            joinedload(Interview.questions).joinedload(InterviewQuestion.evaluation),
        )
        .filter(Interview.user_id == current_user.id)
        .order_by(Interview.created_at.desc())
        .all()
    )
    resumes_count = db.query(Resume).filter(Resume.user_id == current_user.id).count()

    completed = [i for i in interviews if i.status == "completed"]
    in_progress = [i for i in interviews if i.status in {"in_progress", "paused", "created"}]
    scored = [i for i in completed if i.overall_score is not None]

    avg_score = round(sum(i.overall_score for i in scored) / len(scored), 1) if scored else None
    high_score = round(max(i.overall_score for i in scored), 1) if scored else None

    total_answered = 0
    total_seconds = 0
    skill_scores: Dict[str, List[float]] = defaultdict(list)
    type_scores: Dict[str, List[float]] = defaultdict(list)

    for iv in interviews:
        total_seconds += iv.elapsed_seconds or 0
        if iv.overall_score is not None:
            type_scores[iv.interview_type].append(iv.overall_score)
        for q in iv.questions:
            if q.answered_at is not None:
                total_answered += 1
            if q.evaluation is not None and not q.is_skipped:
                skill_name = (q.topic or "General").strip()
                skill_scores[skill_name].append(q.evaluation.score * 10.0)

    trend = [
        TrendPoint(
            date=(i.completed_at or i.created_at).strftime("%b %d"),
            score=round(i.overall_score, 1),
            interview_id=i.id,
            title=i.title,
            interview_type=i.interview_type,
        )
        for i in reversed(scored[:15])
    ]

    all_skills = [
        SkillStat(
            skill=name,
            average_score=round(sum(vals) / len(vals), 1),
            count=len(vals),
        )
        for name, vals in skill_scores.items()
    ]
    all_skills.sort(key=lambda s: s.average_score, reverse=True)
    strongest = [s for s in all_skills if s.average_score >= 60][:5]
    weakest = sorted([s for s in all_skills if s.average_score < 70], key=lambda s: s.average_score)[:5]

    score_by_type = [
        {"type": t.title(), "average_score": round(sum(v) / len(v), 1), "count": len(v)}
        for t, v in type_scores.items()
    ]

    return DashboardStatsOut(
        total_interviews=len(interviews),
        completed_interviews=len(completed),
        in_progress_interviews=len(in_progress),
        average_score=avg_score,
        highest_score=high_score,
        total_questions_answered=total_answered,
        total_practice_minutes=round(total_seconds / 60),
        resumes_count=resumes_count,
        performance_trend=trend,
        strongest_skills=strongest,
        weakest_skills=weakest,
        recent_interviews=[_summary(i) for i in interviews[:6]],
        score_by_type=score_by_type,
    )
