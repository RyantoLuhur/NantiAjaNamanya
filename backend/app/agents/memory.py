"""Agent memory: LangGraph short-term checkpoints + durable DB memory."""

from __future__ import annotations

from typing import Any

from sqlalchemy import delete, select

from app.core.config import get_settings
from app.db.base import SessionLocal
from app.db.models import AgentMemory

_CHECKPOINTER: Any | None = None


def get_checkpointer() -> Any:
    """Short-term memory: a LangGraph checkpointer keyed by run_id.

    The in-process saver is the safe default for the async graph and single
    demo worker. Durable history lives in the ``agent_memory`` table.
    """
    global _CHECKPOINTER
    if _CHECKPOINTER is not None:
        return _CHECKPOINTER

    from langgraph.checkpoint.memory import InMemorySaver

    _CHECKPOINTER = InMemorySaver()
    return _CHECKPOINTER


def load_long_term(user_id: str, limit: int = 8) -> list[dict[str, Any]]:
    with SessionLocal() as db:
        rows = db.scalars(
            select(AgentMemory)
            .where(AgentMemory.user_id == user_id, AgentMemory.memory_type == "long_term")
            .order_by(AgentMemory.updated_at.desc())
            .limit(limit)
        ).all()
        return [
            {"agent": row.agent, "key": row.key, "content": row.content}
            for row in rows
        ]


def load_episodes(user_id: str, limit: int = 5) -> list[dict[str, Any]]:
    with SessionLocal() as db:
        rows = db.scalars(
            select(AgentMemory)
            .where(AgentMemory.user_id == user_id, AgentMemory.memory_type == "episodic")
            .order_by(AgentMemory.created_at.desc())
            .limit(limit)
        ).all()
        return [
            {"runId": row.run_id, "agent": row.agent, "content": row.content}
            for row in rows
        ]


def upsert_long_term(
    user_id: str, agent: str, key: str, content: dict[str, Any]
) -> None:
    with SessionLocal() as db:
        row = db.scalars(
            select(AgentMemory)
            .where(
                AgentMemory.user_id == user_id,
                AgentMemory.agent == agent,
                AgentMemory.memory_type == "long_term",
                AgentMemory.key == key,
            )
            .order_by(AgentMemory.updated_at.desc())
        ).first()
        if row is None:
            row = AgentMemory(
                user_id=user_id,
                agent=agent,
                memory_type="long_term",
                key=key,
                content=content,
            )
            db.add(row)
        else:
            row.content = content
        db.commit()


def record_episode(
    *, user_id: str, run_id: str, agent: str, content: dict[str, Any]
) -> None:
    with SessionLocal() as db:
        existing = db.scalars(
            select(AgentMemory).where(
                AgentMemory.run_id == run_id,
                AgentMemory.memory_type == "episodic",
                AgentMemory.agent == agent,
            )
        ).first()
        if existing is None:
            db.add(
                AgentMemory(
                    user_id=user_id,
                    run_id=run_id,
                    agent=agent,
                    memory_type="episodic",
                    key=run_id,
                    content=content,
                )
            )
        else:
            existing.content = content
        db.commit()
        limit = max(1, get_settings().episodic_memory_limit)
        stale_ids = db.scalars(
            select(AgentMemory.id)
            .where(
                AgentMemory.user_id == user_id,
                AgentMemory.memory_type == "episodic",
            )
            .order_by(AgentMemory.created_at.desc(), AgentMemory.id.desc())
            .offset(limit)
        ).all()
        if stale_ids:
            db.execute(delete(AgentMemory).where(AgentMemory.id.in_(stale_ids)))
            db.commit()
