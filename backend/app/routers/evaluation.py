"""Evaluation lookup endpoints."""
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.interview import AnswerEvaluation, Interview
from app.models.user import User
from app.schemas.evaluation import EvaluationOut
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/evaluations", tags=["Evaluations"])


@router.get("/interview/{interview_id}", response_model=List[EvaluationOut])
def get_interview_evaluations(
    interview_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = (
        db.query(Interview)
        .filter(Interview.id == interview_id, Interview.user_id == current_user.id)
        .first()
    )
    if not interview:
        raise HTTPException(status_code=404, detail="Interview not found.")

    evals = (
        db.query(AnswerEvaluation)
        .filter(AnswerEvaluation.interview_id == interview.id)
        .order_by(AnswerEvaluation.created_at.asc())
        .all()
    )
    return [EvaluationOut.model_validate(e) for e in evals]
