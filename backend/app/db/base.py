from collections.abc import Generator
from typing import Any

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


settings = get_settings()

_connect_args: dict[str, Any] = (
    {"check_same_thread": False} if settings.is_sqlite else {}
)

engine = create_engine(
    settings.database_url,
    connect_args=_connect_args,
    pool_pre_ping=True,
)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# Small additive migrations for the demo SQLite database. create_all() creates
# missing tables but never adds columns to an existing one.
_ADDITIVE_COLUMNS: dict[str, list[tuple[str, str]]] = {
    "users": [
        ("location_preference", "VARCHAR(160)"),
    ],
    "job_listings": [
        ("search_location", "VARCHAR(160)"),
    ],
    "roadmaps": [
        ("skill_name", "VARCHAR(120)"),
        ("gap_id", "VARCHAR(32)"),
        ("saved", "BOOLEAN NOT NULL DEFAULT 1"),
        ("model", "VARCHAR(120)"),
        ("estimate_source", "VARCHAR(32) NOT NULL DEFAULT 'llm_estimate'"),
    ],
    "roadmap_tasks": [
        ("topic", "TEXT NOT NULL DEFAULT ''"),
        ("exercise", "TEXT NOT NULL DEFAULT ''"),
        ("gap_id", "VARCHAR(32)"),
        ("prerequisite_gap_id", "VARCHAR(32)"),
        ("estimate_source", "VARCHAR(32) NOT NULL DEFAULT 'llm_estimate'"),
    ],
    "learning_links": [
        ("source", "VARCHAR(40)"),
        ("duration", "VARCHAR(32)"),
    ],
}


def _ensure_columns() -> None:
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    with engine.begin() as connection:
        for table, columns in _ADDITIVE_COLUMNS.items():
            if table not in existing_tables:
                continue
            present = {column["name"] for column in inspector.get_columns(table)}
            for name, definition in columns:
                if name in present:
                    continue
                connection.execute(
                    text(f'ALTER TABLE {table} ADD COLUMN "{name}" {definition}')
                )
        if "roadmaps" in existing_tables:
            connection.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_roadmaps_user_job_skill "
                    "ON roadmaps (user_id, job_id, skill_name)"
                )
            )
            predicate = "saved = 1" if engine.dialect.name == "sqlite" else "saved IS TRUE"
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_saved_roadmap_user_job_skill "
                    f"ON roadmaps (user_id, job_id, skill_name) WHERE {predicate}"
                )
            )


def init_db() -> None:
    # Importing the models registers every table on Base.metadata.
    from app.db import models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    _ensure_columns()
