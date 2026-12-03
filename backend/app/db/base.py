from collections.abc import Generator
from typing import Any
from pathlib import Path

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings


class Base(DeclarativeBase):
    pass


settings = get_settings()

_connect_args: dict[str, Any] = (
    {"check_same_thread": False, "timeout": 30} if settings.is_sqlite else {}
)

engine = create_engine(
    settings.database_url,
    connect_args=_connect_args,
    pool_pre_ping=True,
)

if settings.is_sqlite:
    @event.listens_for(engine, "connect")
    def _configure_sqlite(dbapi_connection: Any, _connection_record: Any) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA busy_timeout=30000")
        if not settings.database_url.rstrip("/").endswith(":memory:"):
            cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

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
        ("auth_token_hash", "VARCHAR(64)"),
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
        ("phase_data", "JSON NOT NULL DEFAULT '[]'"),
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
            saved_true = "saved IS TRUE" if engine.dialect.name == "postgresql" else "saved = 1"
            saved_false = "FALSE" if engine.dialect.name == "postgresql" else "0"
            connection.execute(
                text(
                    "WITH ranked AS ("
                    "SELECT id, ROW_NUMBER() OVER ("
                    "PARTITION BY user_id, job_id, skill_name "
                    "ORDER BY version DESC, updated_at DESC, id DESC"
                    f") AS position FROM roadmaps WHERE {saved_true} AND skill_name IS NOT NULL) "
                    f"UPDATE roadmaps SET saved={saved_false}, "
                    "change_note='Marked as an older duplicate during schema upgrade' "
                    "WHERE id IN (SELECT id FROM ranked WHERE position > 1)"
                )
            )
            connection.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_roadmaps_user_job_skill "
                    "ON roadmaps (user_id, job_id, skill_name)"
                )
            )
            predicate = saved_true
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_saved_roadmap_user_job_skill "
                    f"ON roadmaps (user_id, job_id, skill_name) WHERE {predicate}"
                )
            )
        if "users" in existing_tables:
            unique_constraints = inspector.get_unique_constraints("users")
            has_token_constraint = any(
                set(item.get("column_names") or []) == {"auth_token_hash"}
                for item in unique_constraints
            )
            index_names = {item["name"] for item in inspector.get_indexes("users")}
            if not has_token_constraint and "uq_users_auth_token_hash" not in index_names:
                connection.execute(
                    text(
                        "CREATE UNIQUE INDEX uq_users_auth_token_hash "
                        "ON users (auth_token_hash)"
                    )
                )
        if "analysis_runs" in existing_tables:
            connection.execute(
                text(
                    "WITH ranked AS ("
                    "SELECT id, ROW_NUMBER() OVER ("
                    "PARTITION BY user_id, kind ORDER BY created_at DESC, id DESC"
                    ") AS position FROM analysis_runs "
                    "WHERE status IN ('queued', 'running')) "
                    "UPDATE analysis_runs SET status='failed', "
                    "error='Superseded duplicate active run during schema upgrade', "
                    "completed_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP "
                    "WHERE id IN (SELECT id FROM ranked WHERE position > 1)"
                )
            )
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_active_run_user_kind "
                    "ON analysis_runs (user_id, kind) "
                    "WHERE status IN ('queued', 'running')"
                )
            )


def init_db() -> None:
    # Importing the models registers every table on Base.metadata.
    from app.db import models  # noqa: F401

    from alembic import command
    from alembic.config import Config

    backend_dir = Path(__file__).resolve().parents[2]
    migration_config = Config(str(backend_dir / "alembic.ini"))
    migration_config.set_main_option(
        "sqlalchemy.url", settings.database_url.replace("%", "%%")
    )
    inspector = inspect(engine)
    app_tables = set(Base.metadata.tables).intersection(inspector.get_table_names())
    has_version_table = inspector.has_table("alembic_version")
    has_version = False
    if has_version_table:
        with engine.connect() as connection:
            has_version = connection.execute(
                text("SELECT 1 FROM alembic_version LIMIT 1")
            ).first() is not None

    if app_tables and not has_version:
        # Adopt legacy or interrupted databases whose tables already exist but
        # have no recorded revision. Additive repairs and create_all() below
        # complete the current schema without replaying CREATE TABLE migrations.
        command.stamp(migration_config, "head")
    else:
        command.upgrade(migration_config, "head")
    _ensure_columns()
    Base.metadata.create_all(bind=engine)
