"""Multi-provider LLM service supporting:
- Ollama (local default, e.g. gemma3:4b, llama3.2:latest)
- Google Gemini API (free tier, user-supplied API key)
- OpenRouter API (user-supplied API key, any model including free models)

Strictly respects the user's chosen provider: never silently switches or falls
back to a cloud API unless explicitly configured by the user.
"""
import json
import logging
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.config import get_settings
from app.utils.json_parser import parse_llm_json

logger = logging.getLogger(__name__)
settings = get_settings()

GEMINI_PRESET_MODELS = [
    {"id": "gemini-2.5-flash", "label": "Gemini 2.5 Flash (Recommended · Free tier)"},
    {"id": "gemini-2.0-flash", "label": "Gemini 2.0 Flash (Fast · Free tier)"},
    {"id": "gemini-2.0-flash-lite", "label": "Gemini 2.0 Flash-Lite (Lightweight)"},
    {"id": "gemini-1.5-flash", "label": "Gemini 1.5 Flash"},
]

OPENROUTER_PRESET_MODELS = [
    {"id": "google/gemma-3-4b-it:free", "label": "Gemma 3 4B IT (Free)"},
    {"id": "google/gemma-3-27b-it:free", "label": "Gemma 3 27B IT (Free)"},
    {"id": "meta-llama/llama-3.3-70b-instruct:free", "label": "Llama 3.3 70B Instruct (Free)"},
    {"id": "deepseek/deepseek-chat-v3-0324:free", "label": "DeepSeek Chat V3 (Free)"},
    {"id": "qwen/qwen-2.5-72b-instruct:free", "label": "Qwen 2.5 72B Instruct (Free)"},
    {"id": "mistralai/mistral-small-3.1-24b-instruct:free", "label": "Mistral Small 3.1 24B (Free)"},
]

VALID_PROVIDERS = {"ollama", "gemini", "openrouter"}


def _mask_key(key: str) -> str:
    k = (key or "").strip()
    if not k:
        return ""
    if len(k) <= 8:
        return "*" * len(k)
    return f"{k[:4]}...{k[-4:]}"


class OllamaUnavailableError(RuntimeError):
    """Raised when the active LLM provider is unreachable, misconfigured, or missing credentials."""

    def __init__(self, message: str, setup_instructions: Optional[List[str]] = None):
        super().__init__(message)
        self.setup_instructions = setup_instructions or []


class GemmaService:
    """Unified async LLM client backing InterviewAI's parsing, questioning, evaluation, and reports."""

    def __init__(self) -> None:
        self.settings_file = Path(settings.LLM_SETTINGS_FILE)
        self.timeout = settings.OLLAMA_TIMEOUT_SECONDS
        self.num_ctx = settings.OLLAMA_NUM_CTX

        # Defaults from .env / config.py
        self.provider: str = settings.LLM_PROVIDER.lower() if settings.LLM_PROVIDER.lower() in VALID_PROVIDERS else "ollama"
        self.base_url: str = settings.OLLAMA_BASE_URL.rstrip("/")
        self.ollama_model: str = settings.OLLAMA_MODEL
        self.gemini_api_key: str = settings.GEMINI_API_KEY
        self.gemini_model: str = settings.GEMINI_MODEL
        self.openrouter_api_key: str = settings.OPENROUTER_API_KEY
        self.openrouter_model: str = settings.OPENROUTER_MODEL

        self._load_persisted_settings()

    @property
    def model(self) -> str:
        """Currently active model identifier."""
        if self.provider == "gemini":
            return self.gemini_model
        if self.provider == "openrouter":
            return self.openrouter_model
        return self.ollama_model

    @property
    def provider_label(self) -> str:
        return {
            "ollama": "Ollama (Local)",
            "gemini": "Google Gemini API",
            "openrouter": "OpenRouter API",
        }.get(self.provider, self.provider)

    def _load_persisted_settings(self) -> None:
        if not self.settings_file.exists():
            return
        try:
            data = json.loads(self.settings_file.read_text(encoding="utf-8"))
            if not isinstance(data, dict):
                return
            prov = str(data.get("provider") or "").lower()
            if prov in VALID_PROVIDERS:
                self.provider = prov
            if data.get("ollama_base_url"):
                self.base_url = str(data["ollama_base_url"]).rstrip("/")
            if data.get("ollama_model"):
                self.ollama_model = str(data["ollama_model"]).strip()
            if "gemini_api_key" in data:
                self.gemini_api_key = str(data["gemini_api_key"] or "").strip()
            if data.get("gemini_model"):
                self.gemini_model = str(data["gemini_model"]).strip()
            if "openrouter_api_key" in data:
                self.openrouter_api_key = str(data["openrouter_api_key"] or "").strip()
            if data.get("openrouter_model"):
                self.openrouter_model = str(data["openrouter_model"]).strip()
        except Exception as exc:
            logger.warning("Could not read LLM settings file %s: %s", self.settings_file, exc)

    def _save_persisted_settings(self) -> None:
        payload = {
            "provider": self.provider,
            "ollama_base_url": self.base_url,
            "ollama_model": self.ollama_model,
            "gemini_api_key": self.gemini_api_key,
            "gemini_model": self.gemini_model,
            "openrouter_api_key": self.openrouter_api_key,
            "openrouter_model": self.openrouter_model,
        }
        self.settings_file.parent.mkdir(parents=True, exist_ok=True)
        self.settings_file.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def get_public_config(self) -> Dict[str, Any]:
        """Return safe LLM configuration without exposing raw API keys."""
        return {
            "provider": self.provider,
            "active_model": self.model,
            "provider_label": self.provider_label,
            "ollama_base_url": self.base_url,
            "ollama_model": self.ollama_model,
            "gemini_model": self.gemini_model,
            "has_gemini_key": bool(self.gemini_api_key),
            "gemini_key_masked": _mask_key(self.gemini_api_key),
            "openrouter_model": self.openrouter_model,
            "has_openrouter_key": bool(self.openrouter_api_key),
            "openrouter_key_masked": _mask_key(self.openrouter_api_key),
            "presets": {
                "gemini": GEMINI_PRESET_MODELS,
                "openrouter": OPENROUTER_PRESET_MODELS,
            },
        }

    def update_config(
        self,
        provider: Optional[str] = None,
        ollama_base_url: Optional[str] = None,
        ollama_model: Optional[str] = None,
        gemini_api_key: Optional[str] = None,
        gemini_model: Optional[str] = None,
        clear_gemini_key: bool = False,
        openrouter_api_key: Optional[str] = None,
        openrouter_model: Optional[str] = None,
        clear_openrouter_key: bool = False,
    ) -> Dict[str, Any]:
        if provider is not None:
            p = provider.strip().lower()
            if p not in VALID_PROVIDERS:
                raise ValueError(f"Unsupported provider '{provider}'. Choose ollama, gemini, or openrouter.")
            self.provider = p

        if ollama_base_url is not None and ollama_base_url.strip():
            self.base_url = ollama_base_url.strip().rstrip("/")
        if ollama_model is not None and ollama_model.strip():
            self.ollama_model = ollama_model.strip()

        if clear_gemini_key:
            self.gemini_api_key = ""
        elif gemini_api_key is not None and gemini_api_key.strip():
            self.gemini_api_key = gemini_api_key.strip()
        if gemini_model is not None and gemini_model.strip():
            self.gemini_model = gemini_model.strip()

        if clear_openrouter_key:
            self.openrouter_api_key = ""
        elif openrouter_api_key is not None and openrouter_api_key.strip():
            self.openrouter_api_key = openrouter_api_key.strip()
        if openrouter_model is not None and openrouter_model.strip():
            self.openrouter_model = openrouter_model.strip()

        self._save_persisted_settings()
        return self.get_public_config()

    def _model_matches(self, available_name: str, target_name: str) -> bool:
        a = available_name.strip().lower()
        t = target_name.strip().lower()
        if a == t:
            return True
        if ":" not in t and a == f"{t}:latest":
            return True
        return False

    async def list_ollama_models(self, base_url: Optional[str] = None) -> Dict[str, Any]:
        url = (base_url or self.base_url).rstrip("/")
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(f"{url}/api/tags")
                response.raise_for_status()
                data = response.json()
            models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
            return {"reachable": True, "models": models, "error": None}
        except httpx.ConnectError:
            return {"reachable": False, "models": [], "error": f"Cannot connect to Ollama at {url}."}
        except Exception as exc:
            return {"reachable": False, "models": [], "error": str(exc)}

    async def check_status(self) -> Dict[str, Any]:
        """Return health status for the currently active LLM provider (plus Ollama model list)."""
        ollama_info = await self.list_ollama_models()

        if self.provider == "gemini":
            if not self.gemini_api_key:
                return {
                    "service": "llm_provider",
                    "provider": "gemini",
                    "provider_label": self.provider_label,
                    "installed_or_running": False,
                    "model": self.gemini_model,
                    "model_available": False,
                    "available_models": ollama_info["models"],
                    "status": "key_missing",
                    "message": "Gemini API is selected, but no API key is configured yet.",
                    "setup_instructions": [
                        "Get a free Gemini API key from https://aistudio.google.com/apikey",
                        "Open Local AI & Settings → AI Model Provider → paste your key and click Save & Activate.",
                    ],
                }
            return {
                "service": "llm_provider",
                "provider": "gemini",
                "provider_label": self.provider_label,
                "installed_or_running": True,
                "model": self.gemini_model,
                "model_available": True,
                "available_models": ollama_info["models"],
                "status": "ready",
                "message": f"Google Gemini API ({self.gemini_model}) is active with key {_mask_key(self.gemini_api_key)}.",
                "setup_instructions": [],
            }

        if self.provider == "openrouter":
            if not self.openrouter_api_key:
                return {
                    "service": "llm_provider",
                    "provider": "openrouter",
                    "provider_label": self.provider_label,
                    "installed_or_running": False,
                    "model": self.openrouter_model,
                    "model_available": False,
                    "available_models": ollama_info["models"],
                    "status": "key_missing",
                    "message": "OpenRouter is selected, but no API key is configured yet.",
                    "setup_instructions": [
                        "Get an API key from https://openrouter.ai/keys",
                        "Open Local AI & Settings → AI Model Provider → paste your key, choose a model, and click Save & Activate.",
                    ],
                }
            return {
                "service": "llm_provider",
                "provider": "openrouter",
                "provider_label": self.provider_label,
                "installed_or_running": True,
                "model": self.openrouter_model,
                "model_available": True,
                "available_models": ollama_info["models"],
                "status": "ready",
                "message": f"OpenRouter ({self.openrouter_model}) is active with key {_mask_key(self.openrouter_api_key)}.",
                "setup_instructions": [],
            }

        # Default: Ollama (local)
        if not ollama_info["reachable"]:
            return {
                "service": "llm_provider",
                "provider": "ollama",
                "provider_label": self.provider_label,
                "installed_or_running": False,
                "model": self.ollama_model,
                "model_available": False,
                "available_models": [],
                "status": "offline",
                "message": f"{ollama_info['error']} Make sure Ollama is installed and running (or switch to Gemini / OpenRouter in Settings).",
                "setup_instructions": [
                    "Install Ollama from https://ollama.com/download",
                    "Start Ollama (open the Ollama app or run: ollama serve)",
                    f"Download the model: ollama pull {self.ollama_model}",
                ],
            }

        models = ollama_info["models"]
        has_model = any(self._model_matches(m, self.ollama_model) for m in models)
        if not has_model:
            return {
                "service": "llm_provider",
                "provider": "ollama",
                "provider_label": self.provider_label,
                "installed_or_running": True,
                "model": self.ollama_model,
                "model_available": False,
                "available_models": models,
                "status": "model_missing",
                "message": f"Ollama is running, but required model '{self.ollama_model}' is not pulled yet.",
                "setup_instructions": [
                    f"Run in your terminal: ollama pull {self.ollama_model}",
                    "Or pick an already-pulled model in Local AI & Settings.",
                ],
            }

        return {
            "service": "llm_provider",
            "provider": "ollama",
            "provider_label": self.provider_label,
            "installed_or_running": True,
            "model": self.ollama_model,
            "model_available": True,
            "available_models": models,
            "status": "ready",
            "message": f"Ollama is running locally with {self.ollama_model} ready.",
            "setup_instructions": [],
        }

    async def ensure_ready(self) -> None:
        status = await self.check_status()
        if status["status"] != "ready":
            raise OllamaUnavailableError(status["message"], status["setup_instructions"])

    async def _generate_ollama(
        self,
        prompt: str,
        system: Optional[str],
        temperature: float,
        num_predict: int,
        base_url: Optional[str] = None,
        model: Optional[str] = None,
    ) -> str:
        target_url = (base_url or self.base_url).rstrip("/")
        target_model = (model or self.ollama_model).strip()
        payload: Dict[str, Any] = {
            "model": target_model,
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

        try:
            async with httpx.AsyncClient(timeout=float(self.timeout)) as client:
                response = await client.post(f"{target_url}/api/generate", json=payload)
                if response.status_code == 404:
                    raise OllamaUnavailableError(
                        f"Model '{target_model}' not found in Ollama.",
                        [f"Run: ollama pull {target_model}"],
                    )
                response.raise_for_status()
                return (response.json().get("response") or "").strip()
        except OllamaUnavailableError:
            raise
        except httpx.ConnectError as exc:
            raise OllamaUnavailableError(
                f"Cannot reach Ollama at {target_url}. Start Ollama locally or switch provider in Settings.",
                ["Run: ollama serve", f"Verify model exists: ollama pull {target_model}"],
            ) from exc
        except httpx.ReadTimeout as exc:
            raise OllamaUnavailableError(
                f"Ollama ({target_model}) timed out after {self.timeout}s. It may still be loading into memory.",
                [f"Pre-warm with: ollama run {target_model}"],
            ) from exc
        except httpx.HTTPError as exc:
            raise OllamaUnavailableError(f"Ollama request failed: {exc}") from exc

    async def _generate_gemini(
        self,
        prompt: str,
        system: Optional[str],
        temperature: float,
        num_predict: int,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
    ) -> str:
        key = (api_key or self.gemini_api_key).strip()
        target_model = (model or self.gemini_model).strip()
        if not key:
            raise OllamaUnavailableError(
                "Gemini API key is missing. Add your free key in Local AI & Settings.",
                ["Get a free key at https://aistudio.google.com/apikey"],
            )

        url = f"https://generativelanguage.googleapis.com/v1beta/models/{target_model}:generateContent"
        body: Dict[str, Any] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max(256, num_predict),
            },
        }
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}

        try:
            async with httpx.AsyncClient(timeout=float(self.timeout)) as client:
                response = await client.post(url, params={"key": key}, json=body)
                if response.status_code in (400, 401, 403):
                    err_msg = response.text[:300]
                    try:
                        err_msg = response.json().get("error", {}).get("message", err_msg)
                    except Exception:
                        pass
                    raise OllamaUnavailableError(
                        f"Gemini API error ({response.status_code}): {err_msg}",
                        ["Verify your Gemini API key and selected model in Settings."],
                    )
                if response.status_code == 429:
                    raise OllamaUnavailableError(
                        "Gemini free-tier rate limit reached. Wait a moment and retry, or switch to Ollama / OpenRouter.",
                        ["Switch provider in Local AI & Settings if needed."],
                    )
                response.raise_for_status()
                data = response.json()
        except OllamaUnavailableError:
            raise
        except httpx.HTTPError as exc:
            raise OllamaUnavailableError(f"Gemini API request failed: {exc}") from exc

        candidates = data.get("candidates") or []
        if not candidates:
            raise OllamaUnavailableError("Gemini returned no candidates (the prompt may have been filtered).")
        parts = (candidates[0].get("content") or {}).get("parts") or []
        text = "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
        return text

    async def _generate_openrouter(
        self,
        prompt: str,
        system: Optional[str],
        temperature: float,
        num_predict: int,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
    ) -> str:
        key = (api_key or self.openrouter_api_key).strip()
        target_model = (model or self.openrouter_model).strip()
        if not key:
            raise OllamaUnavailableError(
                "OpenRouter API key is missing. Add your key in Local AI & Settings.",
                ["Get an API key at https://openrouter.ai/keys"],
            )

        messages: List[Dict[str, str]] = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        headers = {
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "HTTP-Referer": settings.OPENROUTER_SITE_URL,
            "X-Title": settings.OPENROUTER_APP_NAME,
        }
        body: Dict[str, Any] = {
            "model": target_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max(256, num_predict),
        }

        try:
            async with httpx.AsyncClient(timeout=float(self.timeout)) as client:
                response = await client.post(
                    "https://openrouter.ai/api/v1/chat/completions",
                    headers=headers,
                    json=body,
                )
                if response.status_code in (400, 401, 402, 403, 404):
                    err_msg = response.text[:300]
                    try:
                        err_msg = response.json().get("error", {}).get("message", err_msg)
                    except Exception:
                        pass
                    raise OllamaUnavailableError(
                        f"OpenRouter API error ({response.status_code}): {err_msg}",
                        ["Verify your OpenRouter API key and model ID (e.g. google/gemma-3-4b-it:free)."],
                    )
                if response.status_code == 429:
                    raise OllamaUnavailableError(
                        "OpenRouter rate limit hit. Try another free model or wait a moment.",
                        ["Switch model or provider in Local AI & Settings."],
                    )
                response.raise_for_status()
                data = response.json()
        except OllamaUnavailableError:
            raise
        except httpx.HTTPError as exc:
            raise OllamaUnavailableError(f"OpenRouter request failed: {exc}") from exc

        choices = data.get("choices") or []
        if not choices:
            raise OllamaUnavailableError("OpenRouter returned no choices.")
        message = choices[0].get("message") or {}
        return str(message.get("content") or "").strip()

    async def generate(
        self,
        prompt: str,
        system: Optional[str] = None,
        temperature: float = 0.4,
        json_mode: bool = False,  # kept for backwards signature compatibility
        num_predict: int = 1200,
    ) -> str:
        """Route generation to the user's selected provider."""
        if self.provider == "gemini":
            return await self._generate_gemini(prompt, system, temperature, num_predict)
        if self.provider == "openrouter":
            return await self._generate_openrouter(prompt, system, temperature, num_predict)
        return await self._generate_ollama(prompt, system, temperature, num_predict)

    async def test_connection(
        self,
        provider: Optional[str] = None,
        ollama_base_url: Optional[str] = None,
        ollama_model: Optional[str] = None,
        gemini_api_key: Optional[str] = None,
        gemini_model: Optional[str] = None,
        openrouter_api_key: Optional[str] = None,
        openrouter_model: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Run a fast live connectivity test against either supplied overrides or saved config."""
        target_provider = (provider or self.provider).strip().lower()
        t0 = time.perf_counter()
        test_prompt = "Reply with only the single word: OK"

        if target_provider == "gemini":
            key = gemini_api_key.strip() if (gemini_api_key and gemini_api_key.strip()) else self.gemini_api_key
            mdl = (gemini_model or self.gemini_model).strip()
            reply = await self._generate_gemini(test_prompt, None, 0.0, 20, api_key=key, model=mdl)
        elif target_provider == "openrouter":
            key = openrouter_api_key.strip() if (openrouter_api_key and openrouter_api_key.strip()) else self.openrouter_api_key
            mdl = (openrouter_model or self.openrouter_model).strip()
            reply = await self._generate_openrouter(test_prompt, None, 0.0, 20, api_key=key, model=mdl)
        else:
            mdl = (ollama_model or self.ollama_model).strip()
            url = (ollama_base_url or self.base_url).strip()
            reply = await self._generate_ollama(test_prompt, None, 0.0, 20, base_url=url, model=mdl)

        latency_ms = int((time.perf_counter() - t0) * 1000)
        return {
            "ok": True,
            "provider": target_provider,
            "model": mdl,
            "latency_ms": latency_ms,
            "reply": reply[:80],
            "message": f"Connected to {target_provider} ({mdl}) in {latency_ms} ms.",
        }

    async def generate_json(
        self,
        prompt: str,
        system: Optional[str] = None,
        temperature: float = 0.2,
        num_predict: int = 1400,
        max_attempts: int = 2,
        required_keys: Optional[List[str]] = None,
    ) -> Tuple[Optional[Dict[str, Any]], str]:
        """Generate structured JSON from the active LLM provider, retrying once on malformed/empty output."""
        raw_output = ""
        current_prompt = prompt
        for attempt in range(max_attempts):
            raw_output = await self.generate(
                prompt=current_prompt,
                system=system or "You are a precise JSON generator. Return ONLY a single valid JSON object matching the requested schema.",
                temperature=temperature if attempt == 0 else 0.15,
                num_predict=num_predict,
            )
            parsed = parse_llm_json(raw_output)
            has_required = bool(parsed) and (
                not required_keys or all(k in parsed for k in required_keys)
            )
            if has_required:
                return parsed, raw_output

            logger.warning(
                "Invalid/empty/incomplete JSON from %s (%s) on attempt %d (keys=%s). Retrying.",
                self.provider,
                self.model,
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
