"""Ollama / Gemma 3:4B local LLM service.

Strictly local: never falls back to any cloud or paid API.
Provides status checks, clear setup instructions, and robust JSON generation.
"""
import logging
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.config import get_settings
from app.utils.json_parser import parse_llm_json

logger = logging.getLogger(__name__)
settings = get_settings()


class OllamaUnavailableError(RuntimeError):
    """Raised when Ollama is unreachable or the configured model is missing."""

    def __init__(self, message: str, setup_instructions: Optional[List[str]] = None):
        super().__init__(message)
        self.setup_instructions = setup_instructions or []


class GemmaService:
    """Async HTTP client communicating with a local Ollama instance."""

    def __init__(self) -> None:
        self.base_url = settings.OLLAMA_BASE_URL.rstrip("/")
        self.model = settings.OLLAMA_MODEL
        self.timeout = settings.OLLAMA_TIMEOUT_SECONDS
        self.num_ctx = settings.OLLAMA_NUM_CTX

    def _model_matches(self, available_name: str, target_name: str) -> bool:
        a = available_name.strip().lower()
        t = target_name.strip().lower()
        if a == t:
            return True
        if ":" not in t and a == f"{t}:latest":
            return True
        return False

    async def check_status(self) -> Dict[str, Any]:
        """Check whether Ollama is running and whether the configured Gemma model exists."""
        tags_url = f"{self.base_url}/api/tags"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(tags_url)
                response.raise_for_status()
                data = response.json()
        except httpx.ConnectError:
            return {
                "service": "ollama_gemma",
                "installed_or_running": False,
                "model": self.model,
                "model_available": False,
                "available_models": [],
                "status": "offline",
                "message": f"Cannot connect to Ollama at {self.base_url}. Make sure Ollama is installed and running.",
                "setup_instructions": [
                    "Install Ollama from https://ollama.com/download",
                    "Start Ollama (open the Ollama app or run: ollama serve)",
                    f"Download the model: ollama pull {self.model}",
                ],
            }
        except Exception as exc:
            return {
                "service": "ollama_gemma",
                "installed_or_running": False,
                "model": self.model,
                "model_available": False,
                "available_models": [],
                "status": "error",
                "message": f"Error checking Ollama status: {exc}",
                "setup_instructions": [
                    "Verify Ollama is running: ollama list",
                    f"Ensure OLLAMA_BASE_URL ({self.base_url}) is accessible.",
                ],
            }

        models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
        has_model = any(self._model_matches(m, self.model) for m in models)

        if not has_model:
            return {
                "service": "ollama_gemma",
                "installed_or_running": True,
                "model": self.model,
                "model_available": False,
                "available_models": models,
                "status": "model_missing",
                "message": f"Ollama is running, but required model '{self.model}' is not pulled yet.",
                "setup_instructions": [
                    f"Run in your terminal: ollama pull {self.model}",
                    "Refresh status after the download finishes.",
                ],
            }

        return {
            "service": "ollama_gemma",
            "installed_or_running": True,
            "model": self.model,
            "model_available": True,
            "available_models": models,
            "status": "ready",
            "message": f"Ollama is running with {self.model} ready locally.",
            "setup_instructions": [],
        }

    async def ensure_ready(self) -> None:
        status = await self.check_status()
        if status["status"] != "ready":
            raise OllamaUnavailableError(status["message"], status["setup_instructions"])

    async def generate(
        self,
        prompt: str,
        system: Optional[str] = None,
        temperature: float = 0.4,
        json_mode: bool = False,
        num_predict: int = 1200,
    ) -> str:
        """Send a generation request to Ollama /api/generate."""
        payload: Dict[str, Any] = {
            "model": self.model,
            "prompt": prompt,
            "stream": False,
            "options": {
                "temperature": temperature,
                "num_ctx": self.num_ctx,
                "num_predict": num_predict,
                "top_p": 0.9,
            },
        }
        if system:
            payload["system"] = system
        if json_mode:
            payload["format"] = "json"

        url = f"{self.base_url}/api/generate"
        try:
            async with httpx.AsyncClient(timeout=float(self.timeout)) as client:
                response = await client.post(url, json=payload)
                if response.status_code == 404:
                    raise OllamaUnavailableError(
                        f"Model '{self.model}' not found in Ollama.",
                        [f"Run: ollama pull {self.model}"],
                    )
                response.raise_for_status()
                data = response.json()
                return (data.get("response") or "").strip()
        except OllamaUnavailableError:
            raise
        except httpx.ConnectError as exc:
            raise OllamaUnavailableError(
                f"Cannot reach Ollama at {self.base_url}. Please start Ollama locally.",
                [
                    "Run: ollama serve (or launch the Ollama desktop app)",
                    f"Verify model exists: ollama pull {self.model}",
                ],
            ) from exc
        except httpx.ReadTimeout as exc:
            raise OllamaUnavailableError(
                f"Gemma ({self.model}) timed out after {self.timeout}s. "
                "The model may still be loading into memory — please try again.",
                [
                    f"Pre-warm the model with: ollama run {self.model}",
                    "Close heavy GPU/RAM apps if your laptop is under pressure.",
                ],
            ) from exc
        except httpx.HTTPError as exc:
            raise OllamaUnavailableError(
                f"Ollama request failed: {exc}",
                ["Check Ollama logs and ensure the service is healthy."],
            ) from exc

    async def generate_json(
        self,
        prompt: str,
        system: Optional[str] = None,
        temperature: float = 0.2,
        num_predict: int = 1400,
        max_attempts: int = 2,
        required_keys: Optional[List[str]] = None,
    ) -> Tuple[Optional[Dict[str, Any]], str]:
        """Generate structured JSON from Gemma.

        Note: Some Ollama builds with gemma3:4b return an empty `{}` under strict
        grammar-constrained `format="json"` mode. We omit `format="json"` on the
        first attempt and rely on prompt instructions + robust fence/brace parsing,
        and reject empty objects or responses missing required keys.
        """
        raw_output = ""
        current_prompt = prompt
        for attempt in range(max_attempts):
            raw_output = await self.generate(
                prompt=current_prompt,
                system=system or "You are a precise JSON generator. Return ONLY a single valid JSON object matching the requested schema.",
                temperature=temperature if attempt == 0 else 0.15,
                json_mode=False,
                num_predict=num_predict,
            )
            parsed = parse_llm_json(raw_output)
            has_required = bool(parsed) and (
                not required_keys or all(k in parsed for k in required_keys)
            )
            if has_required:
                return parsed, raw_output

            logger.warning(
                "Invalid/empty/incomplete JSON from Gemma on attempt %d (keys=%s). Retrying.",
                attempt + 1,
                list(parsed.keys()) if isinstance(parsed, dict) else None,
            )
            if not parsed:
                current_prompt = prompt + "\n\nIMPORTANT: Output a NON-EMPTY valid JSON object with ALL required keys filled in."
            else:
                current_prompt = (
                    "Your previous output was NOT valid JSON or missed required keys. "
                    "Convert it into a strictly valid JSON object with NO extra text.\n\n"
                    f"PREVIOUS OUTPUT:\n{raw_output[:4000]}\n\n"
                    "Return ONLY the corrected JSON object."
                )
        return None, raw_output


gemma_service = GemmaService()
