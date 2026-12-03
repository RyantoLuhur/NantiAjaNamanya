"""Assessment pipeline: deterministic tools, honest events, SSE progress.

The stage names and ordering match PRD section 8.5. Every number is computed in
Python; the only network work is discovery (live search when configured, saved run
otherwise) and optional link checks.
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from typing import Any

from app.core.config import get_settings
from app.core.events import registry
from app.db.base import SessionLocal
from app.db.models import AnalysisRun, RunEvent, User, utcnow
from app.services.assessment import apply_evidence_progress, run_assessment

ROLE_LABELS = {
    "ai-ml": "Junior AI / ML Engineer",
    "data-analyst": "Junior Data Analyst",
}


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


def _run_context(run_id: str) -> dict[str, Any]:
    with SessionLocal() as db:
        run = db.get(AnalysisRun, run_id)
        if run is None:
            return {}
        user = db.get(User, run.user_id) if run.user_id else None
        return {
            "kind": run.kind,
            "user_name": user.name if user else "",
            "role_family": (user.role_family if user else None) or "ai-ml",
            "skill_count": len(user.skills) if user else 0,
            "course_count": len(user.courses) if user else 0,
        }


async def run_assessment_pipeline(run_id: str) -> None:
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

    async def pause() -> None:
        if delay:
            await asyncio.sleep(delay)

    try:
        context = await asyncio.to_thread(_run_context, run_id)
        if not context:
            raise ValueError("Run not found")

        role_label = ROLE_LABELS.get(context["role_family"], context["role_family"])
        await asyncio.to_thread(_set_run_status, run_id, "running")

        await emit(
            "orchestrator",
            "plan",
            "running",
            f"Planning a {context['kind'].replace('_', ' ')} for {role_label}.",
            {"kind": context["kind"], "skills": context["skill_count"]},
        )
        await pause()
        await emit("orchestrator", "plan", "done", "Workflow planned.", {"scaffold": False})
        await pause()

        if context["kind"] == "reassess":
            promoted = await asyncio.to_thread(apply_evidence_progress, _user_id(run_id))
            await emit(
                "profile_analyst",
                "profile",
                "running",
                "Promoting evidence-linked roadmap progress.",
                {"promoted": len(promoted)},
            )
            await pause()
            await emit(
                "profile_analyst",
                "profile",
                "done",
                f"Promoted {len(promoted)} evidence-linked skill(s)." if promoted else "No new evidence-linked progress.",
                {"promoted": promoted},
            )
        else:
            await emit(
                "profile_analyst",
                "profile",
                "running",
                f"Reading {context['skill_count']} confirmed skill(s).",
                {"skills": context["skill_count"]},
            )
            await pause()
            await emit("profile_analyst", "profile", "done", "Profile loaded.")
        await pause()

        if context["course_count"]:
            await emit(
                "profile_analyst",
                "curriculum",
                "running",
                f"Preparing {context['course_count']} course(s) for coverage mapping.",
                {"courses": context["course_count"]},
            )
            await pause()
            await emit(
                "profile_analyst",
                "curriculum",
                "done",
                "Curriculum ready. Coverage is classified per requirement.",
            )
            await pause()

        await emit(
            "market_intelligence",
            "search",
            "running",
            "Fetching entry-level postings from permitted sources.",
        )
        result = await asyncio.to_thread(run_assessment, run_id)
        await emit(
            "market_intelligence",
            "search",
            "done",
            f"Fetched {result['jobCount']} posting(s) via {result['provider']}.",
            {
                "postings": result["jobCount"],
                "valid": result["validPostings"],
                "provider": result["provider"],
                "byFixture": result["byFixture"],
            },
        )
        await pause()

        await emit(
            "market_intelligence",
            "extract",
            "done",
            "Requirements extracted, normalised and deduplicated.",
            {"valid": result["validPostings"]},
        )
        await pause()

        await emit(
            "tool.calculate_job_match",
            "ranking",
            "done",
            "Postings scored and ranked deterministically.",
            {"jobs": result["jobCount"]},
        )
        await pause()

        validator = result["validator"]
        await emit(
            "evidence_validator",
            "audit",
            "running",
            "Auditing sources, sample size and coverage wording.",
            {"threshold": validator["threshold"]},
        )
        await pause()
        await emit(
            "evidence_validator",
            "audit",
            "done" if validator["confidence"] != "Low" else "warning",
            f"Validator confidence: {validator['confidence']}.",
            {"warnings": validator["warnings"], "confidence": validator["confidence"]},
        )
        await pause()

        await emit(
            "orchestrator",
            "result",
            "done",
            f"{result['jobCount']} ranked posting(s) ready; select one for gaps.",
            {
                "jobCount": result["jobCount"],
                "validPostings": result["validPostings"],
                "confidence": validator["confidence"],
                "newPostings": len(result.get("newPostings", [])),
            },
        )
        await asyncio.to_thread(_set_run_status, run_id, "completed")
    except Exception as exc:  # noqa: BLE001 - surface any failure to the client
        await emit("orchestrator", "error", "failed", str(exc))
        await asyncio.to_thread(_set_run_status, run_id, "failed", str(exc))
    finally:
        channel.close()


def _user_id(run_id: str) -> str:
    with SessionLocal() as db:
        run = db.get(AnalysisRun, run_id)
        return run.user_id if run and run.user_id else ""
