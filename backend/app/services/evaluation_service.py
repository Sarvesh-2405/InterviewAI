"""Answer evaluation engine powered by local Gemma 3:4B via Ollama."""
import logging
import re
from typing import Any, Dict, Optional

from app.services.gemma_service import gemma_service
from app.utils.json_parser import clamp_score, ensure_str_list
from app.utils.prompts import evaluate_answer_prompt

logger = logging.getLogger(__name__)

_DONT_KNOW_PATTERNS = re.compile(
    r"^\s*(i\s*(do\s*not|don'?t)\s*know|no\s*idea|not\s*sure|pass|skip|idk|can'?t\s*remember|i\s*have\s*no\s*idea|blanking)\s*[.!?]*\s*$",
    re.IGNORECASE,
)


def _derive_quality(score: float, is_unknown: bool = False) -> str:
    if is_unknown or score < 2.0:
        return "unknown"
    if score >= 7.5:
        return "strong"
    if score >= 4.0:
        return "partial"
    return "weak"


def _normalize_evaluation(raw: Dict[str, Any], candidate_answer: str, is_skipped: bool) -> Dict[str, Any]:
    """Validate and enforce internal consistency across all evaluation scores."""
    correctness = clamp_score(raw.get("correctness"), 0.0, 10.0, 0.0)
    relevance = clamp_score(raw.get("relevance"), 0.0, 10.0, 0.0)
    conceptual = clamp_score(
        raw.get("conceptual_understanding", correctness), 0.0, 10.0, correctness
    )
    completeness = clamp_score(raw.get("completeness"), 0.0, 10.0, 0.0)
    clarity = clamp_score(raw.get("clarity"), 0.0, 10.0, 0.0)

    # Weighted objective average keeps scores consistent with sub-dimensions
    weighted_avg = round(
        correctness * 0.30
        + relevance * 0.20
        + conceptual * 0.20
        + completeness * 0.15
        + clarity * 0.15,
        1,
    )

    llm_score = clamp_score(raw.get("score"), 0.0, 10.0, weighted_avg)
    # Prevent large discrepancies between overall score and sub-scores
    if abs(llm_score - weighted_avg) > 1.8:
        score = round((llm_score * 0.35 + weighted_avg * 0.65), 1)
    else:
        score = llm_score

    # Safety guardrail: technically incorrect answers cannot receive high scores
    if correctness <= 3.0 and score > 4.5:
        score = round(min(score, correctness + 1.0), 1)

    is_unknown = is_skipped or bool(_DONT_KNOW_PATTERNS.match(candidate_answer or ""))
    if is_unknown:
        score = min(score, 1.5)
        correctness = min(correctness, 1.0)
        completeness = min(completeness, 1.0)

    strengths = ensure_str_list(raw.get("strengths"), 6)
    missing_points = ensure_str_list(raw.get("missing_points"), 6)
    feedback = str(raw.get("feedback") or "").strip()
    ideal_answer = str(raw.get("ideal_answer") or "").strip()
    follow_up_question = str(raw.get("follow_up_question") or "").strip() or None

    if not feedback:
        feedback = (
            "The answer was evaluated by Gemma. Review the ideal answer and missing points to strengthen this topic."
        )
    if not ideal_answer:
        ideal_answer = "No ideal answer was returned by the local model. Consider reviewing this topic in official documentation."

    raw_quality = str(raw.get("answer_quality") or "").strip().lower()
    if raw_quality in {"strong", "partial", "weak", "unknown"} and not is_unknown:
        # Ensure quality label matches score bucket
        derived = _derive_quality(score, is_unknown)
        answer_quality = derived if abs(score - {"strong": 8.5, "partial": 5.5, "weak": 3.0, "unknown": 1.0}[raw_quality]) > 2.5 else raw_quality
    else:
        answer_quality = _derive_quality(score, is_unknown)

    return {
        "score": clamp_score(score, 0.0, 10.0),
        "correctness": correctness,
        "relevance": relevance,
        "conceptual_understanding": conceptual,
        "completeness": completeness,
        "clarity": clarity,
        "strengths": strengths,
        "missing_points": missing_points,
        "feedback": feedback,
        "ideal_answer": ideal_answer,
        "follow_up_question": follow_up_question,
        "answer_quality": answer_quality,
    }


class EvaluationService:
    async def evaluate_answer(
        self,
        question_text: str,
        topic: str,
        interview_type: str,
        difficulty: str,
        candidate_answer: str,
        parsed_resume: Optional[Dict[str, Any]] = None,
        is_skipped: bool = False,
    ) -> Dict[str, Any]:
        """Evaluate a candidate's response using Gemma 3:4B."""
        cleaned_answer = (candidate_answer or "").strip()

        if is_skipped or not cleaned_answer:
            # Still ask Gemma for an ideal answer so the candidate learns, without faking a score
            ideal = "Skipped question. Review this topic and practice explaining the core concept with a concrete example."
            try:
                raw_json, raw_text = await gemma_service.generate_json(
                    prompt=(
                        f"Provide a clear, concise ideal interview answer (3-5 sentences) for this "
                        f"{difficulty} {interview_type} question.\nQuestion: {question_text}\n"
                        'Return ONLY JSON: {"ideal_answer": "...", "missing_points": ["key point 1", "key point 2"]}'
                    ),
                    temperature=0.2,
                    num_predict=500,
                )
                if raw_json and raw_json.get("ideal_answer"):
                    ideal = str(raw_json["ideal_answer"]).strip()
                    missing = ensure_str_list(raw_json.get("missing_points"), 5)
                else:
                    missing = ["No answer was submitted"]
            except Exception as exc:
                logger.warning("Could not fetch ideal answer for skipped question: %s", exc)
                raw_text = ""
                missing = ["No answer was submitted"]

            return {
                "score": 0.0,
                "correctness": 0.0,
                "relevance": 0.0,
                "conceptual_understanding": 0.0,
                "completeness": 0.0,
                "clarity": 0.0,
                "strengths": [],
                "missing_points": missing,
                "feedback": "This question was skipped. We will move on to another topic from your resume.",
                "ideal_answer": ideal,
                "follow_up_question": None,
                "answer_quality": "unknown",
                "raw_llm_output": raw_text,
            }

        prompt = evaluate_answer_prompt(
            question_text=question_text,
            topic=topic,
            interview_type=interview_type,
            difficulty=difficulty,
            candidate_answer=cleaned_answer,
            parsed_resume=parsed_resume,
        )
        parsed, raw_output = await gemma_service.generate_json(
            prompt=prompt,
            temperature=0.15,
            num_predict=1100,
            max_attempts=2,
            required_keys=["score", "correctness", "feedback"],
        )

        if parsed is None:
            raise RuntimeError(
                "Gemma returned a malformed evaluation response that could not be parsed as JSON. "
                "Please try submitting again."
            )

        normalized = _normalize_evaluation(parsed, cleaned_answer, is_skipped=False)
        normalized["raw_llm_output"] = raw_output
        return normalized


evaluation_service = EvaluationService()
