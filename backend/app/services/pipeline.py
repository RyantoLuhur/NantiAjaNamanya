"""Run the LangGraph assessment pipeline and translate node events to SSE.

Each LangGraph node emits custom chunks via ``get_stream_writer``. The graph is
executed on a worker thread (LangGraph attaches the writer to the synchronous
streaming context) and chunks are bridged back to the event loop, so every chunk
becomes a live SSE event, persisted to ``run_events`` and published to the
in-process channel used by ``/api/runs/{id}/events``.
"""

from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.exc import OperationalError

from app.agents.graph import compiled_graph, graph_config, initial_state
from app.agents.memory import get_checkpointer
from app.core.events import registry
from app.core.config import get_settings
from app.db.base import SessionLocal
from app.db.models import AnalysisRun, RunEvent, utcnow

logger = logging.getLogger(__name__)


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
    for attempt in range(4):
        try:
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
            return
        except OperationalError as exc:
            if "locked" in str(exc).lower() and attempt < 3:
                time.sleep(0.15 * (attempt + 1))
                continue
            logger.warning(
                "Skipping run_events write after DB lock run_id=%s seq=%s",
                run_id,
                event.get("seq"),
            )
            return


async def _run_assessment_pipeline(run_id: str) -> None:
    channel = registry.get(run_id)
    if channel is None:
        return

    seq = 0

    async def emit_chunk(chunk: dict[str, Any]) -> None:
        nonlocal seq
        seq += 1
        event = {
            "seq": seq,
            "runId": run_id,
            "agent": str(chunk.get("agent") or "orchestrator"),
            "stage": str(chunk.get("stage") or "node"),
            "status": str(chunk.get("status") or "running"),
            "message": str(chunk.get("message") or ""),
            "payload": chunk.get("payload") or {},
            "at": datetime.now(timezone.utc).isoformat(),
        }
        if event["status"] == "failed":
            logger.error(
                "Assessment node failed run_id=%s agent=%s stage=%s",
                run_id,
                event["agent"],
                event["stage"],
            )
        channel.publish(event)
        await asyncio.to_thread(_persist_event, run_id, event)

    try:
        state = await asyncio.to_thread(initial_state, run_id)
        if state.get("error"):
            raise ValueError(str(state["error"]))

        await asyncio.to_thread(_set_run_status, run_id, "running")

        graph = compiled_graph()
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[Any] = asyncio.Queue()
        sentinel = object()

        def worker() -> None:
            # LangGraph's custom stream writer is bound to the sync context.
            try:
                for chunk in graph.stream(
                    state,
                    config=graph_config(run_id),
                    stream_mode="custom",
                ):
                    loop.call_soon_threadsafe(queue.put_nowait, chunk)
            except BaseException as exc:  # noqa: BLE001 - forwarded to the loop
                loop.call_soon_threadsafe(queue.put_nowait, exc)
            finally:
                loop.call_soon_threadsafe(queue.put_nowait, sentinel)

        worker_task = asyncio.create_task(asyncio.to_thread(worker))
        try:
            while True:
                item = await queue.get()
                if item is sentinel:
                    break
                if isinstance(item, BaseException):
                    raise item
                if isinstance(item, dict):
                    await emit_chunk(item)
        finally:
            await worker_task

        # finalize_node normally marks the run complete; guard against a graph
        # that ended early without reaching it.
        with SessionLocal() as db:
            run = db.get(AnalysisRun, run_id)
            status = run.status if run else "failed"
        if status not in {"completed", "failed"}:
            await asyncio.to_thread(_set_run_status, run_id, "completed")
    except Exception as exc:  # noqa: BLE001 - surface any failure to the client
        safe_exception = Exception(type(exc).__name__)
        logger.error(
            "Assessment pipeline failed run_id=%s exception_type=%s",
            run_id,
            type(exc).__name__,
            exc_info=(type(safe_exception), safe_exception, exc.__traceback__),
        )
        await emit_chunk(
            {
                "agent": "orchestrator",
                "stage": "error",
                "status": "failed",
                "message": str(exc),
            }
        )
        await asyncio.to_thread(_set_run_status, run_id, "failed", str(exc))
    finally:
        # Checkpoints only support the active run; long-term and episodic memory
        # are persisted separately in the database.
        try:
            await asyncio.to_thread(get_checkpointer().delete_thread, run_id)
        except Exception:  # noqa: BLE001 - cleanup must not mask run outcome
            logger.warning("Checkpoint cleanup failed run_id=%s", run_id)
        channel.close()
        registry.drop(run_id)


_RUN_LIMITER = asyncio.Semaphore(max(1, get_settings().max_concurrent_runs))


async def run_assessment_pipeline(run_id: str) -> None:
    """Run at most the configured number of assessments per process."""
    async with _RUN_LIMITER:
        await _run_assessment_pipeline(run_id)
