"""InterviewAI FastAPI Application Entry Point."""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import init_db
from app.routers import auth, evaluation, interview, reports, resume, system

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)-8s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)
settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing %s database and local storage...", settings.APP_NAME)
    init_db()
    settings.upload_path
    settings.audio_cache_path
    yield
    logger.info("Shutting down %s.", settings.APP_NAME)


app = FastAPI(
    title="InterviewAI API",
    description="Local-first, resume-based voice AI mock interview platform powered by Gemma 3:4B, Faster-Whisper, and Kokoro 82M.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(system.router)
app.include_router(auth.router)
app.include_router(resume.router)
app.include_router(interview.router)
app.include_router(evaluation.router)
app.include_router(reports.router)


@app.get("/")
def root():
    return {
        "name": settings.APP_NAME,
        "version": "1.0.0",
        "status": "online",
        "local_only": True,
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {"status": "ok"}
