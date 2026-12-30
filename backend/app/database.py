"""SQLAlchemy database engine, session factory, and declarative base.

Designed for SQLite by default and seamless migration to PostgreSQL by
changing DATABASE_URL in .env.
"""
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker

from app.config import get_settings

settings = get_settings()

is_sqlite = settings.DATABASE_URL.startswith("sqlite")

engine_kwargs = {
    "pool_pre_ping": True,
}
if is_sqlite:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
else:
    engine_kwargs["pool_size"] = 10
    engine_kwargs["max_overflow"] = 20

engine = create_engine(settings.DATABASE_URL, **engine_kwargs)

if is_sqlite:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db():
    """FastAPI dependency providing a scoped database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    """Create all database tables if they do not exist and apply lightweight migrations."""
    from sqlalchemy import inspect, text
    from app.models import user, resume, interview  # noqa: F401

    Base.metadata.create_all(bind=engine)

    # Lightweight additive column check for existing SQLite/PostgreSQL databases
    inspector = inspect(engine)
    if "interviews" in inspector.get_table_names():
        existing_cols = {c["name"] for c in inspector.get_columns("interviews")}
        with engine.begin() as conn:
            if "proctor_violations" not in existing_cols:
                conn.execute(text("ALTER TABLE interviews ADD COLUMN proctor_violations INTEGER NOT NULL DEFAULT 0"))
            if "proctor_events" not in existing_cols:
                col_type = "JSON" if not is_sqlite else "TEXT"
                conn.execute(text(f"ALTER TABLE interviews ADD COLUMN proctor_events {col_type}"))
