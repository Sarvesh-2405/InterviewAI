"""Interview lifecycle, dynamic Q&A, evaluation submission, and WebSocket updates."""
import logging
from datetime import datetime, timezone
from typing import Dict, List, Set

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session, joinedload

from app.database import SessionLocal, get_db
from app.models.interview import AnswerEvaluation, Interview, InterviewQuestion
from app.models.resume import Resume
from app.models.user import User
from app.schemas.evaluation import EvaluationOut
from app.schemas.interview import (
    InterviewCreate,
    InterviewOut,
    InterviewQuestionOut,
    InterviewStateUpdate,
    InterviewSummaryOut,
    NextQuestionResponse,
    ProctorEventCreate,
    SubmitAnswerRequest,
    SubmitAnswerResponse,
)
from app.services.auth_service import get_current_user, get_user_from_token_str
from app.services.evaluation_service import evaluation_service
from app.services.gemma_service import OllamaUnavailableError
from app.services.interview_manager import interview_manager

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Interviews"])


class ConnectionManager:
    def __init__(self) -> None:
        self._rooms: Dict[int, Set[WebSocket]] = {}

    async def connect(self, interview_id: int, ws: WebSocket) -> None:
        await ws.accept()
        self._rooms.setdefault(interview_id, set()).add(ws)

    def disconnect(self, interview_id: int, ws: WebSocket) -> None:
        if interview_id in self._rooms:
            self._rooms[interview_id].discard(ws)
            if not self._rooms[interview_id]:
                del self._rooms[interview_id]

    async def broadcast(self, interview_id: int, event: dict) -> None:
        for ws in list(self._rooms.get(interview_id, set())):
            try:
                await ws.send_json(event)
            except Exception:
                self.disconnect(interview_id, ws)


ws_manager = ConnectionManager()


def _serialize_summary(interview: Interview) -> InterviewSummaryOut:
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


def _serialize_full(interview: Interview) -> InterviewOut:
    base = _serialize_summary(interview)
    questions = [InterviewQuestionOut.model_validate(q) for q in interview.questions]
    return InterviewOut(
        **base.model_dump(),
        focus_topics=interview.focus_topics or [],
        covered_topics=interview.covered_topics or [],
        proctor_events=interview.proctor_events or [],
        questions=questions,
    )


def _get_owned_interview(db: Session, interview_id: int, user_id: int) -> Interview:
    interview = (
        db.query(Interview)
        .options(
            joinedload(Interview.resume),
            joinedload(Interview.questions).joinedload(InterviewQuestion.evaluation),
        )
        .filter(Interview.id == interview_id, Interview.user_id == user_id)
        .first()
    )
    if not interview:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    return interview


@router.post("/api/interviews", response_model=InterviewOut, status_code=status.HTTP_201_CREATED)
async def create_interview(
    payload: InterviewCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resume = (
        db.query(Resume)
        .filter(Resume.id == payload.resume_id, Resume.user_id == current_user.id)
        .first()
    )
    if not resume:
        raise HTTPException(status_code=404, detail="Selected resume was not found.")

    type_labels = {
        "technical": "Technical Interview",
        "project": "Project-Based Interview",
        "hr": "HR & Behavioral Interview",
        "mixed": "Mixed Interview",
    }
    title = (payload.title or "").strip() or f"{type_labels[payload.interview_type]} ({payload.difficulty.title()})"

    interview = Interview(
        user_id=current_user.id,
        resume_id=resume.id,
        title=title,
        interview_type=payload.interview_type,
        difficulty=payload.difficulty,
        total_questions=payload.total_questions,
        mode=payload.mode,
        status="created",
        focus_topics=payload.focus_topics or [],
        covered_topics=[],
    )
    db.add(interview)
    db.commit()
    db.refresh(interview)
    return _serialize_full(_get_owned_interview(db, interview.id, current_user.id))


@router.get("/api/interviews", response_model=List[InterviewSummaryOut])
def list_interviews(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interviews = (
        db.query(Interview)
        .options(joinedload(Interview.resume), joinedload(Interview.questions))
        .filter(Interview.user_id == current_user.id)
        .order_by(Interview.created_at.desc())
        .all()
    )
    return [_serialize_summary(i) for i in interviews]


@router.get("/api/interviews/{interview_id}", response_model=InterviewOut)
def get_interview(
    interview_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _serialize_full(_get_owned_interview(db, interview_id, current_user.id))


@router.post("/api/interviews/{interview_id}/start", response_model=NextQuestionResponse)
async def start_interview(
    interview_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = _get_owned_interview(db, interview_id, current_user.id)
    if interview.questions:
        latest = interview.questions[-1]
        return NextQuestionResponse(
            interview_status=interview.status,
            is_complete=interview.status == "completed",
            question=InterviewQuestionOut.model_validate(latest),
        )

    await ws_manager.broadcast(interview_id, {"type": "status", "state": "generating_question"})
    try:
        q, audio_error = await interview_manager.generate_next_question(db, interview)
    except OllamaUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": str(exc), "setup_instructions": exc.setup_instructions},
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    q_out = InterviewQuestionOut.model_validate(q) if q else None
    await ws_manager.broadcast(
        interview_id,
        {
            "type": "question_ready",
            "question": q_out.model_dump(mode="json") if q_out else None,
            "audio_error": audio_error,
        },
    )
    return NextQuestionResponse(
        interview_status=interview.status,
        is_complete=False,
        question=q_out,
        audio_error=audio_error,
    )


@router.post("/api/interviews/{interview_id}/answer", response_model=SubmitAnswerResponse)
async def submit_answer(
    interview_id: int,
    payload: SubmitAnswerRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = _get_owned_interview(db, interview_id, current_user.id)
    question = next((q for q in interview.questions if q.id == payload.question_id), None)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found in this interview.")

    if payload.elapsed_seconds is not None:
        interview.elapsed_seconds = max(interview.elapsed_seconds, payload.elapsed_seconds)

    if question.evaluation:
        action = interview_manager._determine_next_action(interview, question)
        complete = len(interview.questions) >= interview.total_questions
        return SubmitAnswerResponse(
            question=InterviewQuestionOut.model_validate(question),
            evaluation=EvaluationOut.model_validate(question.evaluation),
            is_interview_complete=complete,
            next_question_available=not complete,
            suggested_action="complete" if complete else action,
        )

    await ws_manager.broadcast(interview_id, {"type": "status", "state": "evaluating_answer"})
    parsed_resume = (interview.resume.parsed_data or {}) if interview.resume else {}

    try:
        eval_data = await evaluation_service.evaluate_answer(
            question_text=question.question_text,
            topic=question.topic or "General",
            interview_type=interview.interview_type,
            difficulty=question.difficulty or interview.difficulty,
            candidate_answer=payload.answer_text,
            parsed_resume=parsed_resume,
            is_skipped=payload.is_skipped,
        )
    except OllamaUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": str(exc), "setup_instructions": exc.setup_instructions},
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    question.candidate_answer = payload.answer_text.strip()
    question.original_transcript = (
        payload.original_transcript.strip() if payload.original_transcript else None
    )
    question.answer_duration_seconds = payload.answer_duration_seconds
    question.is_skipped = payload.is_skipped
    question.answered_at = datetime.now(timezone.utc)

    evaluation = AnswerEvaluation(
        question_id=question.id,
        interview_id=interview.id,
        score=eval_data["score"],
        correctness=eval_data["correctness"],
        relevance=eval_data["relevance"],
        conceptual_understanding=eval_data["conceptual_understanding"],
        completeness=eval_data["completeness"],
        clarity=eval_data["clarity"],
        strengths=eval_data["strengths"],
        missing_points=eval_data["missing_points"],
        feedback=eval_data["feedback"],
        ideal_answer=eval_data["ideal_answer"],
        follow_up_question=eval_data["follow_up_question"],
        answer_quality=eval_data["answer_quality"],
        raw_llm_output=eval_data.get("raw_llm_output"),
    )
    db.add(evaluation)
    db.commit()
    db.refresh(question)
    db.refresh(evaluation)

    is_complete = question.question_number >= interview.total_questions
    suggested_action = (
        "complete" if is_complete else interview_manager._determine_next_action(interview, question)
    )

    eval_out = EvaluationOut.model_validate(evaluation)
    await ws_manager.broadcast(
        interview_id,
        {
            "type": "evaluation_ready",
            "question_id": question.id,
            "evaluation": eval_out.model_dump(mode="json"),
            "suggested_action": suggested_action,
            "is_interview_complete": is_complete,
        },
    )

    return SubmitAnswerResponse(
        question=InterviewQuestionOut.model_validate(question),
        evaluation=eval_out,
        is_interview_complete=is_complete,
        next_question_available=not is_complete,
        suggested_action=suggested_action,
    )


@router.post("/api/interviews/{interview_id}/next", response_model=NextQuestionResponse)
async def next_question(
    interview_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = _get_owned_interview(db, interview_id, current_user.id)

    if interview.status == "completed" or len(interview.questions) >= interview.total_questions:
        return NextQuestionResponse(
            interview_status=interview.status,
            is_complete=True,
            question=None,
        )

    await ws_manager.broadcast(interview_id, {"type": "status", "state": "generating_question"})
    try:
        q, audio_error = await interview_manager.generate_next_question(db, interview)
    except OllamaUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"message": str(exc), "setup_instructions": exc.setup_instructions},
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    if q is None:
        return NextQuestionResponse(
            interview_status=interview.status,
            is_complete=True,
            question=None,
        )

    q_out = InterviewQuestionOut.model_validate(q)
    await ws_manager.broadcast(
        interview_id,
        {
            "type": "question_ready",
            "question": q_out.model_dump(mode="json"),
            "audio_error": audio_error,
        },
    )
    return NextQuestionResponse(
        interview_status=interview.status,
        is_complete=False,
        question=q_out,
        audio_error=audio_error,
    )


@router.patch("/api/interviews/{interview_id}/state", response_model=InterviewSummaryOut)
async def update_interview_state(
    interview_id: int,
    payload: InterviewStateUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    interview = _get_owned_interview(db, interview_id, current_user.id)
    if payload.elapsed_seconds is not None:
        interview.elapsed_seconds = max(interview.elapsed_seconds, payload.elapsed_seconds)

    if payload.action == "pause" and interview.status == "in_progress":
        interview.status = "paused"
    elif payload.action == "resume" and interview.status == "paused":
        interview.status = "in_progress"
    elif payload.action == "end":
        has_eval = any(q.evaluation is not None for q in interview.questions)
        interview.status = "completed" if has_eval else "abandoned"
        interview.completed_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(interview)
    await ws_manager.broadcast(
        interview_id,
        {"type": "state_changed", "status": interview.status, "elapsed_seconds": interview.elapsed_seconds},
    )
    return _serialize_summary(interview)


@router.post("/api/interviews/{interview_id}/proctor-event")
async def log_proctor_event(
    interview_id: int,
    payload: ProctorEventCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record a screen-sharing/focus/tab proctoring event during an interview."""
    interview = _get_owned_interview(db, interview_id, current_user.id)
    events = list(interview.proctor_events or [])
    entry = {
        "event_type": payload.event_type,
        "detail": payload.detail or payload.event_type.replace("_", " ").title(),
        "elapsed_seconds": payload.elapsed_seconds if payload.elapsed_seconds is not None else interview.elapsed_seconds,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    events.append(entry)
    interview.proctor_events = events[-100:]
    interview.proctor_violations = (interview.proctor_violations or 0) + 1
    db.commit()
    db.refresh(interview)
    await ws_manager.broadcast(
        interview_id,
        {
            "type": "proctor_alert",
            "event": entry,
            "total_violations": interview.proctor_violations,
        },
    )
    return {
        "proctor_violations": interview.proctor_violations,
        "event": entry,
    }


@router.delete("/api/interviews/{interview_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_interview(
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
    db.delete(interview)
    db.commit()
    return None


@router.websocket("/ws/interview/{interview_id}")
async def interview_websocket(websocket: WebSocket, interview_id: int, token: str = ""):
    db = SessionLocal()
    try:
        user = get_user_from_token_str(token, db)
        if not user:
            await websocket.close(code=4401)
            return
        interview = (
            db.query(Interview)
            .filter(Interview.id == interview_id, Interview.user_id == user.id)
            .first()
        )
        if not interview:
            await websocket.close(code=4404)
            return
    finally:
        db.close()

    await ws_manager.connect(interview_id, websocket)
    await websocket.send_json({"type": "connected", "interview_id": interview_id})
    try:
        while True:
            msg = await websocket.receive_json()
            if msg.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        ws_manager.disconnect(interview_id, websocket)
    except Exception:
        ws_manager.disconnect(interview_id, websocket)
