# InterviewAI — Local Resume-Based Voice AI Interview Platform

InterviewAI is a full-stack mock interview platform powered **100% by local AI models** — no paid APIs, no cloud LLMs, and your resume stays on your machine.

- **LLM Brain:** Gemma 3:4B via **Ollama** (resume structuring, dynamic question generation, follow-ups, answer evaluation, performance reports)
- **Speech-to-Text:** **Faster-Whisper** (local transcription of completed microphone recordings)
- **Text-to-Speech:** **Kokoro 82M** (natural English interviewer voice with local WAV caching)
- **Optional VAD:** **Silero VAD** (client-side silence detection works out of the box; Silero VAD can be enabled server-side)
- **PDF Parsing:** **PyMuPDF** (`fitz`)
- **Backend:** Python FastAPI + REST + WebSocket + SQLAlchemy (SQLite default, PostgreSQL-ready)
- **Frontend:** React 18 + Vite + Tailwind CSS + Framer Motion + Recharts + Lucide Icons

---

## Architecture

```
InterviewAI/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── models/        # user.py, resume.py, interview.py
│   │   ├── schemas/       # auth.py, resume.py, interview.py, evaluation.py, report.py
│   │   ├── routers/       # auth.py, resume.py, interview.py, evaluation.py, reports.py, system.py
│   │   ├── services/      # auth_service, resume_parser, gemma_service, whisper_service,
│   │   │                  # kokoro_service, vad_service, evaluation_service, interview_manager
│   │   └── utils/         # prompts.py, json_parser.py
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    └── src/
        ├── components/    # AIAvatar, Logo, SystemStatusModal, ProtectedRoute, LoadingSpinner
        ├── context/       # AuthContext, ToastContext
        ├── hooks/         # useAudioRecorder, useSpeechPlayer, useTimer
        ├── layouts/       # AppLayout
        ├── pages/         # LandingPage, AuthPage, DashboardPage, ResumesPage,
        │                  # ConfigureInterviewPage, InterviewRoomPage, ReportPage,
        │                  # HistoryPage, SettingsPage
        ├── services/      # api.js
        └── utils/         # format.js
```

---

## Hardware Optimization (Intel i5-13420H / 16GB RAM / RTX 3050 4–6GB VRAM)

By default in `backend/.env`:
- **Gemma 3:4B** runs via Ollama (GPU/auto) — `OLLAMA_MODEL=gemma3:4b`, `OLLAMA_NUM_CTX=4096`
- **Faster-Whisper** runs on **CPU with `int8`** (`WHISPER_MODEL=small`, `WHISPER_DEVICE=cpu`, `WHISPER_COMPUTE_TYPE=int8`) so it never competes with Gemma for VRAM
- **Kokoro 82M** runs on **CPU** (`KOKORO_DEVICE=cpu`) and caches synthesized WAV files under `backend/audio_cache/` for instant replay
- All models are **lazy-loaded once** and kept in memory rather than reloaded per request

---

## Setup Instructions

### 1. Install Ollama & Gemma 3:4B

1. Download and install Ollama from [https://ollama.com/download](https://ollama.com/download).
2. Ensure Ollama is running (launch the Ollama app, or run `ollama serve`).
3. Pull Gemma 3:4B:
   ```bash
   ollama pull gemma3:4b
   ```
4. Verify:
   ```bash
   ollama list
   ```

### 2. Backend Setup (FastAPI + Local AI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

> **Note for Kokoro 82M:**
> - **Python 3.13+ (recommended):** `kokoro-onnx` is installed via `requirements.txt` and bundles `espeakng-loader`. Download `kokoro-v1.0.onnx` and `voices-v1.0.bin` from [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases) and place them inside `backend/models/`.
> - **Python 3.10–3.12 alternative:** You can install PyTorch `kokoro` (`pip install kokoro soundfile`) and `espeak-ng` instead; `kokoro_service.py` automatically supports both backends.
>
> **Note for Faster-Whisper:** The first time you transcribe an answer, Faster-Whisper automatically downloads the `small` model weights and caches them locally. For faster CPU inference you can set `WHISPER_MODEL=base` in `backend/.env`.
>
> **Optional Silero VAD:** Run `pip install silero-vad` and set `ENABLE_SILERO_VAD=true` in `backend/.env`. Browser-side silence detection and Faster-Whisper's built-in `vad_filter` are already enabled by default.

Start the backend server:
```bash
uvicorn app.main:app --reload --port 8000
```

Interactive API docs will be available at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs).

### 3. Frontend Setup (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite automatically proxies `/api` and `/ws` requests to `http://127.0.0.1:8000`.

---

## Migrating from SQLite to PostgreSQL

The SQLAlchemy models use portable column types (`String`, `Integer`, `Float`, `Text`, `Boolean`, `DateTime`, `JSON`). To switch to PostgreSQL:

1. Install driver: `pip install psycopg2-binary`
2. Update `backend/.env`:
   ```env
   DATABASE_URL=postgresql+psycopg2://user:password@localhost:5432/interviewai
   ```
3. Restart FastAPI — tables are created automatically on startup.

---

## Key Features & Design Notes

- **Truthful Voice Pipeline:** Microphone recording captures completed answers and sends them to FastAPI for local Faster-Whisper transcription (not fake "streaming"). Candidates can review and edit the transcript before submitting.
- **Acoustic Feedback Prevention:** Clicking the microphone automatically pauses active Kokoro audio playback so the AI never records its own voice.
- **Dynamic Interview Logic:**
  - Strong answer (`>= 7.5/10`) → deeper follow-up probing architecture/edge cases
  - Partial answer (`4.0–7.4/10`) → targeted clarification question
  - Weak / unknown / skipped → politely moves to a different uncovered resume topic
  - Anti-repetition similarity check prevents asking the same question twice
- **Honest Evaluation Guardrails:** Overall scores are validated against sub-scores (correctness, relevance, conceptual understanding, completeness, clarity), technically incorrect answers are capped, and AI disclaimer notices are always displayed.
