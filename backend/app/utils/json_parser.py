"""Robust JSON extraction and validation helpers for local LLM outputs."""
import json
import re
from typing import Any, Dict, List, Optional


_CODE_FENCE_RE = re.compile(r"```(?:json)?\s*([\s\S]*?)```", re.IGNORECASE)
_TRAILING_COMMA_RE = re.compile(r",\s*([}\]])")


def _clean_json_text(text: str) -> str:
    text = text.strip()
    # Replace smart quotes that smaller models occasionally emit
    text = (
        text.replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2018", "'")
        .replace("\u2019", "'")
    )
    text = _TRAILING_COMMA_RE.sub(r"\1", text)
    return text


def _extract_balanced_json(text: str) -> Optional[str]:
    """Find the first balanced JSON object {...} in text."""
    start = text.find("{")
    if start == -1:
        return None
    depth = 0
    in_string = False
    escape = False
    for i in range(start, len(text)):
        ch = text[i]
        if escape:
            escape = False
            continue
        if ch == "\\":
            escape = True
            continue
        if ch == '"':
            in_string = not in_string
            continue
        if in_string:
            continue
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return text[start : i + 1]
    return None


def parse_llm_json(raw_text: str) -> Optional[Dict[str, Any]]:
    """Parse a JSON object from raw LLM output, tolerating fences & extra prose."""
    if not raw_text or not isinstance(raw_text, str):
        return None

    candidates: List[str] = []

    # 1. Direct parse
    candidates.append(raw_text)

    # 2. Inside markdown code fences
    for match in _CODE_FENCE_RE.finditer(raw_text):
        candidates.append(match.group(1))

    # 3. Balanced brace extraction
    balanced = _extract_balanced_json(raw_text)
    if balanced:
        candidates.append(balanced)

    for cand in candidates:
        cleaned = _clean_json_text(cand)
        try:
            parsed = json.loads(cleaned)
            if isinstance(parsed, dict):
                return parsed
        except (json.JSONDecodeError, ValueError):
            continue

    return None


def clamp_score(value: Any, low: float = 0.0, high: float = 10.0, default: float = 0.0) -> float:
    """Safely convert a score to a bounded float rounded to 1 decimal place."""
    if value is None:
        return default
    try:
        if isinstance(value, str):
            match = re.search(r"-?\d+(?:\.\d+)?", value)
            if not match:
                return default
            num = float(match.group(0))
        else:
            num = float(value)
    except (ValueError, TypeError):
        return default
    return round(max(low, min(high, num)), 1)


def ensure_str_list(value: Any, max_items: int = 12) -> List[str]:
    """Normalize an LLM field into a clean list of non-empty strings."""
    if not value:
        return []
    if isinstance(value, str):
        parts = [p.strip(" -\t•") for p in re.split(r"[\n;]+", value) if p.strip(" -\t•")]
        return parts[:max_items]
    if isinstance(value, list):
        out: List[str] = []
        for item in value:
            if isinstance(item, str) and item.strip():
                out.append(item.strip())
            elif isinstance(item, dict):
                text = item.get("name") or item.get("title") or item.get("text") or str(item)
                if str(text).strip():
                    out.append(str(text).strip())
        return out[:max_items]
    return []
