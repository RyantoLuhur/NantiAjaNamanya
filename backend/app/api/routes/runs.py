import asyncio

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.events import registry
from app.db.base import get_db
from app.db.models import AnalysisRun, RunEvent, User
from app.schemas.runs import RunCreate, RunDetail, RunEventRead, RunRead
from app.services.pipeline import run_assessment_pipeline

router = APIRouter(prefix="/runs", tags=["runs"])


@router.post("", response_model=RunRead, status_code=status.HTTP_201_CREATED)
async def create_run(payload: RunCreate, db: Session = Depends(get_db)) -> AnalysisRun:
    if payload.user_id is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="userId is required"
        )

    user = db.get(User, payload.user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if payload.role_family is not None:
        user.role_family = payload.role_family

    if payload.kind == "full_assessment":
        if not user.skills:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Confirm at least one skill before running the assessment.",
            )
        if user.profile_confirmed_at is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Confirm the profile first (POST /api/users/{id}/confirm).",
            )

    run = AnalysisRun(user_id=user.id, kind=payload.kind, status="queued")
    db.add(run)
    db.commit()
    db.refresh(run)

    registry.create(run.id)
    asyncio.create_task(run_assessment_pipeline(run.id))
    return run


@router.get("/{run_id}", response_model=RunDetail)
def get_run(run_id: str, db: Session = Depends(get_db)) -> RunDetail:
    run = db.get(AnalysisRun, run_id)
    if run is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Run not found")

    events = db.scalars(
        select(RunEvent).where(RunEvent.run_id == run_id).order_by(RunEvent.seq)
    ).all()

    return RunDetail(
        **RunRead.model_validate(run).model_dump(),
        events=[RunEventRead.model_validate(event) for event in events],
    )


@router.get("/{run_id}/events")
async def stream_run_events(
    run_id: str,
    request: Request,
    last_event_id: str | None = Header(default=None),
) -> StreamingResponse:
    channel = registry.get(run_id)
    if channel is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                "No live stream for this run. The server may have restarted; "
                "fetch /api/runs/{run_id} for the stored events."
            ),
        )

    parsed_id = int(last_event_id) if last_event_id and last_event_id.isdigit() else None

    async def generate():
        async for frame in channel.stream(parsed_id):
            if await request.is_disconnected():
                break
            yield frame

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
