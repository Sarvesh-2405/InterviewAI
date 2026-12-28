"""Structured prompts for Gemma 3:4B across parsing, questioning, evaluation, and reporting."""
import json
from typing import Any, Dict, List, Optional


def resume_extraction_prompt(raw_text: str) -> str:
    truncated = raw_text[:12000]
    return f"""You are a precise resume parser. Extract ONLY facts explicitly present in the resume text below.
CRITICAL RULES:
- NEVER invent, assume, or add skills, projects, companies, degrees, or certifications that are NOT in the resume text.
- If a field is missing, return an empty string "" or an empty list [].
- Separate programming languages (Python, Java, JavaScript, SQL, etc.) from frameworks (React, FastAPI, TensorFlow, etc.) and databases (PostgreSQL, MongoDB, etc.).
- Return ONLY a valid JSON object with NO markdown, NO extra commentary.

Required JSON schema:
{{
  "candidate_name": "",
  "email": "",
  "phone": "",
  "summary": "",
  "education": [
    {{"institution": "", "degree": "", "field": "", "year": "", "gpa": ""}}
  ],
  "technical_skills": [],
  "programming_languages": [],
  "frameworks": [],
  "databases": [],
  "tools": [],
  "projects": [
    {{"name": "", "description": "", "technologies": [], "highlights": []}}
  ],
  "work_experience": [
    {{"company": "", "role": "", "duration": "", "highlights": []}}
  ],
  "certifications": []
}}

RESUME TEXT:
\"\"\"
{truncated}
\"\"\"

Return ONLY the JSON object."""


def _compact_resume_summary(parsed_resume: Dict[str, Any]) -> str:
    """Build a concise, token-efficient summary of the candidate's resume for Gemma 3:4B."""
    compact = {
        "name": parsed_resume.get("candidate_name", ""),
        "education": parsed_resume.get("education", [])[:3],
        "programming_languages": parsed_resume.get("programming_languages", [])[:12],
        "frameworks": parsed_resume.get("frameworks", [])[:12],
        "technical_skills": parsed_resume.get("technical_skills", [])[:18],
        "databases": parsed_resume.get("databases", [])[:8],
        "tools": parsed_resume.get("tools", [])[:10],
        "projects": parsed_resume.get("projects", [])[:5],
        "work_experience": parsed_resume.get("work_experience", [])[:4],
        "certifications": parsed_resume.get("certifications", [])[:6],
    }
    return json.dumps(compact, ensure_ascii=False, indent=2)


def generate_question_prompt(
    parsed_resume: Dict[str, Any],
    interview_type: str,
    difficulty: str,
    question_number: int,
    total_questions: int,
    asked_questions: List[Dict[str, str]],
    covered_topics: List[str],
    last_qa: Optional[Dict[str, Any]] = None,
    focus_topics: Optional[List[str]] = None,
) -> str:
    resume_json = _compact_resume_summary(parsed_resume)
    asked_block = ""
    if asked_questions:
        lines = [f"- Q{i+1} [{q.get('topic', 'General')}]: {q.get('question', '')}" for i, q in enumerate(asked_questions[-12:])]
        asked_block = "\n".join(lines)
    else:
        asked_block = "None yet — this is the opening question."

    type_guidance = {
        "technical": "Focus on core computer science, programming languages, frameworks, databases, and technical concepts explicitly listed on the candidate's resume.",
        "project": "Focus deeply on the candidate's actual projects and work experience — architecture decisions, trade-offs, implementation details, debugging, and results.",
        "hr": "Focus on behavioral, teamwork, leadership, conflict resolution, motivation, and situational questions anchored to the candidate's actual projects or experience.",
        "mixed": "Balance technical fundamentals, project/architecture deep dives, and occasional behavioral questions based on the candidate's resume.",
    }.get(interview_type, "Ask relevant resume-based interview questions.")

    difficulty_guidance = {
        "beginner": "Ask clear foundational conceptual questions suitable for entry-level candidates.",
        "intermediate": "Ask practical application, trade-off, and how/why implementation questions.",
        "advanced": "Ask deep architectural, edge-case, scaling, optimization, and design trade-off questions.",
    }.get(difficulty, "Ask intermediate-level questions.")

    dynamic_block = ""
    if last_qa:
        quality = last_qa.get("answer_quality", "partial")
        follow_up_hint = last_qa.get("follow_up_question", "")
        if quality == "strong":
            dynamic_block = f"""
DYNAMIC INTERVIEWER INSTRUCTION (Previous answer was STRONG, score {last_qa.get('score')}/10):
Previous Q: {last_qa.get('question')}
Candidate A: {last_qa.get('answer')}
Because the candidate answered well, either ask a DEEPER follow-up probing edge cases/trade-offs/architecture on this same topic (suggested direction: "{follow_up_hint}"), OR transition naturally to an uncovered resume topic if this topic already had 2 consecutive questions. Do NOT repeat the previous question."""
        elif quality == "partial":
            dynamic_block = f"""
DYNAMIC INTERVIEWER INSTRUCTION (Previous answer was PARTIAL, score {last_qa.get('score')}/10):
Previous Q: {last_qa.get('question')}
Candidate A: {last_qa.get('answer')}
Missing points: {last_qa.get('missing_points')}
Ask a focused CLARIFICATION or follow-up question targeting the missing concept (suggested direction: "{follow_up_hint}"), unless we have already asked a follow-up on this exact topic."""
        else:
            dynamic_block = f"""
DYNAMIC INTERVIEWER INSTRUCTION (Previous answer was WEAK or candidate did not know, score {last_qa.get('score')}/10):
Previous Q: {last_qa.get('question')}
Candidate A: {last_qa.get('answer')}
Acknowledge politely if appropriate in one brief phrase, and MOVE ON to a DIFFERENT relevant topic from the resume. Do NOT repeat or dwell on the previous question."""

    focus_block = f"\nCandidate-selected focus topics: {', '.join(focus_topics)}" if focus_topics else ""
    covered_block = ", ".join(covered_topics[-12:]) if covered_topics else "None"

    return f"""You are a realistic, professional, supportive AI technical interviewer conducting question {question_number} of {total_questions}.
Interview Type: {interview_type} — {type_guidance}
Difficulty: {difficulty} — {difficulty_guidance}{focus_block}

CRITICAL RULES:
- Base EVERY question strictly on skills, languages, frameworks, databases, projects, or experience actually present in the resume JSON below. Never fabricate a project or skill not listed.
- NEVER repeat or closely paraphrase any previously asked question.
- Keep the question natural, conversational, concise (1-3 sentences), and suitable for being spoken aloud.
- Ask ONE focused question at a time.

CANDIDATE RESUME:
{resume_json}

ALREADY COVERED TOPICS: {covered_block}

PREVIOUSLY ASKED QUESTIONS:
{asked_block}
{dynamic_block}

Return ONLY a valid JSON object matching this exact schema (no markdown, no extra text):
{{
  "question": "Your single spoken interview question here.",
  "topic": "Short 1-3 word topic/skill name from resume (e.g. React Hooks, RAG Pipeline, PostgreSQL)",
  "category": "technical | project | hr | follow_up | clarification",
  "is_follow_up": false,
  "difficulty": "{difficulty}"
}}"""


def evaluate_answer_prompt(
    question_text: str,
    topic: str,
    interview_type: str,
    difficulty: str,
    candidate_answer: str,
    parsed_resume: Optional[Dict[str, Any]] = None,
) -> str:
    resume_ctx = ""
    if parsed_resume:
        resume_ctx = f"\nRelevant candidate skills/projects: {json.dumps(parsed_resume.get('technical_skills', [])[:10] + parsed_resume.get('frameworks', [])[:8], ensure_ascii=False)}"

    return f"""You are an expert, fair, objective technical interviewer evaluating a candidate's answer.

Question Topic: {topic or 'General'}
Interview Type: {interview_type}
Difficulty: {difficulty}{resume_ctx}

QUESTION ASKED:
\"\"\"{question_text}\"\"\"

CANDIDATE'S ANSWER:
\"\"\"{candidate_answer}\"\"\"

EVALUATION RULES:
1. Evaluate conceptual accuracy and actual meaning — DO NOT just match keywords.
2. DO NOT penalize the candidate for using different wording or phrasing if technically accurate.
3. DO NOT award high scores (above 4) to technically incorrect, off-topic, hallucinated, or meaningless answers.
4. If the candidate admits they don't know or gives almost no answer, score honestly low (0 to 2), set answer_quality to "unknown", and provide an encouraging, educational feedback and ideal answer.
5. Keep all sub-scores (correctness, relevance, conceptual_understanding, completeness, clarity) consistent with the overall score (0-10 scale).
6. answer_quality must be one of: "strong" (score >= 7.5), "partial" (score 4.0 to 7.4), "weak" (score 2.0 to 3.9), "unknown" (score < 2.0 or candidate didn't know).

Return ONLY a valid JSON object matching this exact schema (EVERY numeric score MUST be on a 0 to 10 scale):
Scoring rubric (0-10):
- 9-10: Exceptional, thorough, technically accurate with clear trade-offs/examples.
- 7-8: Solid and accurate; covers core mechanics well with minor details omitted.
- 5-6: Partially correct; mentions right concepts at a high level but lacks depth.
- 3-4: Weak or vague; major conceptual gaps or incomplete reasoning.
- 0-2: Incorrect, irrelevant, or candidate did not know.

{{
  "score": "<number from 0 to 10>",
  "correctness": "<number from 0 to 10>",
  "relevance": "<number from 0 to 10>",
  "conceptual_understanding": "<number from 0 to 10>",
  "completeness": "<number from 0 to 10>",
  "clarity": "<number from 0 to 10>",
  "answer_quality": "strong | partial | weak | unknown",
  "strengths": ["specific strength 1"],
  "missing_points": ["specific missing point 1"],
  "feedback": "Constructive, concise 2-3 sentence feedback explaining the evaluation.",
  "ideal_answer": "A clear, accurate, well-structured model answer to the question.",
  "follow_up_question": "One natural deeper follow-up or clarification question (or empty string if moving on)."
}}"""


def generate_report_prompt(
    interview_type: str,
    difficulty: str,
    qa_summary: List[Dict[str, Any]],
    scores: Dict[str, float],
) -> str:
    qa_json = json.dumps(qa_summary[:20], ensure_ascii=False, indent=2)
    return f"""You are a senior career coach and technical interviewer writing a constructive post-interview performance report.

Interview Type: {interview_type}
Difficulty: {difficulty}
Computed Averages (0-100 scale): {json.dumps(scores)}

QUESTION & EVALUATION SUMMARY:
{qa_json}

IMPORTANT:
- Base everything ONLY on the actual questions, answers, and evaluations above.
- Be honest, encouraging, and actionable.
- Note that AI evaluation is a practice aid, not a definitive judgment of ability.

Return ONLY a valid JSON object with NO markdown and NO extra commentary:
{{
  "summary": "3-4 sentence executive summary of the candidate's performance.",
  "strong_areas": ["area 1", "area 2"],
  "weak_areas": ["area 1", "area 2"],
  "topics_to_revise": ["topic 1", "topic 2", "topic 3"],
  "improvement_plan": [
    {{
      "priority": "high",
      "topic": "Topic name",
      "action": "Specific actionable study or practice step.",
      "resource_hint": "What kind of exercise or documentation to review."
    }}
  ]
}}"""
