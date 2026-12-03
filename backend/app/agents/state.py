"""Shared LangGraph state and node event helpers."""

from __future__ import annotations

from typing import Any, TypedDict


class AgentState(TypedDict, total=False):
    """State threaded through the fixed Section 8.5 graph."""

    run_id: str
    user_id: str
    kind: str
    role_family: str
    role_label: str
    skill_count: int
    course_count: int
    mode: str  # cv_only | cv_curriculum
    profile: dict[str, Any]
    market: dict[str, Any]
    assessment: dict[str, Any]
    validator: dict[str, Any]
    coaching: dict[str, Any]
    warnings: list[str]
    node_errors: list[str]
    retry_count: int
    retry_stage: str
    error: str | None
    done: bool


def emit(
    agent: str,
    stage: str,
    status: str,
    message: str,
    payload: dict[str, Any] | None = None,
) -> None:
    """Publish a node event to the LangGraph custom stream.

    The pipeline translator turns these chunks into SSE frames and persists
    them to ``run_events``.
    """
    try:
        from langgraph.config import get_stream_writer

        writer = get_stream_writer()
    except Exception:  # noqa: BLE001 - running outside a graph stream
        writer = None
    if writer is None:
        return
    writer(
        {
            "agent": agent,
            "stage": stage,
            "status": status,
            "message": message,
            "payload": payload or {},
        }
    )
