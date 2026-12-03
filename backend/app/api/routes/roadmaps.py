from fastapi import APIRouter, HTTPException, status

from app.schemas.roadmaps import (
    FindMoreResponse,
    RoadmapRead,
    TaskUpdate,
    TaskUpdateResponse,
)
from app.services import assessment

router = APIRouter(prefix="/roadmaps", tags=["roadmaps"])


@router.get("/{roadmap_id}", response_model=RoadmapRead)
def get_roadmap(roadmap_id: str) -> RoadmapRead:
    roadmap = assessment.get_roadmap(roadmap_id)
    if roadmap is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Roadmap not found")
    return RoadmapRead.model_validate(roadmap)


@router.patch("/{roadmap_id}/tasks/{task_id}", response_model=TaskUpdateResponse)
def update_task(roadmap_id: str, task_id: str, payload: TaskUpdate) -> TaskUpdateResponse:
    try:
        updated = assessment.update_task(
            roadmap_id,
            task_id,
            marking=payload.marking,
            status=payload.status,
            note=payload.note,
            evidence_link=payload.evidence_link,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)
        ) from exc
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Roadmap or task not found"
        )
    return TaskUpdateResponse(**updated)


@router.post(
    "/{roadmap_id}/tasks/{task_id}/find-more",
    response_model=FindMoreResponse,
    status_code=status.HTTP_201_CREATED,
)
def find_more(roadmap_id: str, task_id: str) -> FindMoreResponse:
    try:
        result = assessment.find_more_links(roadmap_id, task_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Roadmap or task not found"
        )
    return FindMoreResponse(**result)
