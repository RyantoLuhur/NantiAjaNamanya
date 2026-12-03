"""Scaffold pipeline that emits the PRD agent stages over SSE.

This is deliberately a stub: the stages, agents and ordering are real, the work
inside them is not wired yet. Replace ``run_stub_pipeline`` with the orchestrator
while keeping the event shape so the UI needs no change.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any

from app.core.config import get_settings
from app.core.events import registry
from app.db.base import SessionLocal
from app.db.models import AnalysisRun, RunEvent, utcnow

# (agent, stage, message, payload)
STAGES: list[tuple[str, str, str, dict[str, Any]]] = [
    (
        "orchestrator",
        "plan",
        "Planning the assessment workflow.",
        {"mode": "full_assessment", "steps": 8},
    ),
    (
        "profile_analyst",
        "profile",
        "Reading the confirmed profile and study year.",
        {"scaffold": True},
    ),
    (
        "profile_analyst",
        "curriculum",
        "Mapping course titles and years to job requirements.",
        {"scaffold": True},
    ),
    (
        "market_intelligence",
        "search",
        "Searching permitted sources for entry-level postings.",
        {"scaffold": True},
    ),
    (
        "market_intelligence",
        "extract",
        "Extracting requirements and deduplicating postings.",
        {"scaffold": True},
    ),
    (
        "tool.calculate_job_match",
        "ranking",
        "Scoring and ranking postings in Python.",
        {"scaffold": True},
    ),
    (
        "evidence_validator",
        "audit",
        "Auditing sources, sample sizes and coverage claims.",
        {"threshold": 30, "scaffold": True},
    ),
    (
        "career_coach",
        "roadmap",
        "Drafting roadmap phases and advice.",
        {"scaffold": True},
    ),
]


def _set_run_status(run_id: str, status: str, error: str | None = None) -> None:
    with SessionLocal() as db:
        run = db.get(AnalysisRun, run_id)
        if run is None:
            return
        run.status = status
        run.error = error
        run.updated_at = utcnow()
        if status in {"completed", "failed"}:
            run.completed_at = utcnow()
        db.commit()


def _persist_event(run_id: str, event: dict[str, Any]) -> None:
    with SessionLocal() as db:
        db.add(
            RunEvent(
                run_id=run_id,
                seq=event["seq"],
                agent=event["agent"],
                stage=event["stage"],
                status=event["status"],
                message=event["message"],
                payload=event.get("payload") or {},
            )
        )
        db.commit()


async def run_stub_pipeline(run_id: str) -> None:
    channel = registry.get(run_id)
    if channel is None:
        return

    delay = max(get_settings().pipeline_stage_delay, 0)
    seq = 0

    async def emit(
        agent: str,
        stage: str,
        status: str,
        message: str,
        payload: dict[str, Any] | None = None,
    ) -> None:
        nonlocal seq
        seq += 1
        event = {
            "seq": seq,
            "runId": run_id,
            "agent": agent,
            "stage": stage,
            "status": status,
            "message": message,
            "payload": payload or {},
            "at": datetime.now(timezone.utc).isoformat(),
        }
        channel.publish(event)
        await asyncio.to_thread(_persist_event, run_id, event)

    try:
        await asyncio.to_thread(_set_run_status, run_id, "running")

        for agent, stage, message, payload in STAGES:
            await emit(agent, stage, "running", message, payload)
            if delay:
                await asyncio.sleep(delay)
            await emit(agent, stage, "done", f"{stage} finished.", payload)

        await emit(
            "orchestrator",
            "result",
            "done",
            "Run finished. Scaffold stages only; real tools are not wired yet.",
            {"scaffold": True, "stages": len(STAGES)},
        )
        await asyncio.to_thread(_set_run_status, run_id, "completed")
    except Exception as exc:  # noqa: BLE001 - surface any failure to the client
        await emit("orchestrator", "error", "failed", str(exc), {"scaffold": True})
        await asyncio.to_thread(_set_run_status, run_id, "failed", str(exc))
    finally:
        channel.close()
