from datetime import datetime

from pydantic import Field

from app.schemas.common import CamelModel


class RoadmapCreate(CamelModel):
    hours_per_week: float | None = Field(default=None, gt=0, le=80)
    target_date: str | None = None


class LearningLinkRead(CamelModel):
    id: str
    title: str
    url: str
    provider: str | None = None
    level: str | None = None
    cost: str | None = None
    tier: int | None = None
    kind: str | None = None
    last_checked: str | None = None
    checked: bool = False


class RoadmapTaskRead(CamelModel):
    id: str
    phase: str
    order_index: int
    title: str
    task_type: str
    is_prerequisite: bool
    status: str
    current_level: str | None = None
    target_level: str | None = None
    priority: str | None = None
    curriculum_status: str | None = None
    objective: str
    milestone: str
    advice: str
    est_duration: str | None = None
    est_hours: float
    evidence_link: str | None = None
    note: str = ""
    find_more_used: bool = False
    links: list[LearningLinkRead] = Field(default_factory=list)
    suggested_search: str = ""


class RoadmapRead(CamelModel):
    id: str
    user_id: str
    job_id: str
    job_title: str = ""
    company: str = ""
    version: int
    summary: str
    change_note: str = ""
    total_hours: float | None = None
    hours_per_week: float | None = None
    target_date: str | None = None
    created_at: datetime
    tasks: list[RoadmapTaskRead] = Field(default_factory=list)


class RoadmapCreated(CamelModel):
    roadmap_id: str
    version: int


class TaskUpdate(CamelModel):
    marking: str | None = None
    status: str | None = None
    note: str | None = None
    evidence_link: str | None = None


class TaskUpdateResponse(CamelModel):
    change_note: str
    summary: str
    total_hours: float
    task: RoadmapTaskRead


class FindMoreResponse(CamelModel):
    links: list[LearningLinkRead] = Field(default_factory=list)
    find_more_used: bool
    suggested_search: str = ""
