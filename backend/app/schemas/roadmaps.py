from datetime import datetime

from pydantic import Field

from app.schemas.common import CamelModel


class RoadmapCreate(CamelModel):
    hours_per_week: float | None = Field(default=None, gt=0, le=80)
    target_date: str | None = None


class SkillRoadmapGenerate(CamelModel):
    """One selected gap per generation. No other skill may be mixed in."""

    skill_name: str = Field(min_length=1, max_length=120)
    hours_per_week: float | None = Field(default=None, gt=0, le=80)
    target_date: str | None = None


class SkillRoadmapLinkDraft(CamelModel):
    title: str
    url: str
    provider: str | None = None
    level: str | None = None
    cost: str | None = None
    kind: str | None = None
    source: str | None = None
    duration: str | None = None
    last_checked: str | None = None
    checked: bool = False


class SkillRoadmapTaskDraft(CamelModel):
    title: str = Field(min_length=1, max_length=200)
    gap_id: str = ""
    prerequisite_gap_id: str = ""
    topic: str = ""
    exercise: str = ""
    milestone: str = ""
    advice: str = ""
    est_hours: float = Field(gt=0, le=200)
    est_duration: str = ""
    estimate_source: str = "llm_estimate"
    links: list[SkillRoadmapLinkDraft] = Field(default_factory=list)
    resource_note: str = ""
    suggested_search: str = ""


class SkillRoadmapPhaseDraft(CamelModel):
    title: str = Field(min_length=1, max_length=120)
    objective: str = ""
    project: str = ""
    milestone: str = ""
    est_hours: float = Field(gt=0, le=400)
    tasks: list[SkillRoadmapTaskDraft] = Field(min_length=1, max_length=8)


class SkillRoadmapDraft(CamelModel):
    skill: str = Field(min_length=1, max_length=120)
    gap_id: str = ""
    job_id: str = ""
    job_title: str = ""
    company: str = ""
    current_level: str = "None"
    target_level: str = "Beginner"
    priority: str = "Medium"
    demand_pct: float | None = None
    demand_citation: str = ""
    coverage: str | None = None
    gap_type: str = "learn"
    overview: str = ""
    phases: list[SkillRoadmapPhaseDraft] = Field(min_length=3, max_length=4)
    total_hours: float = 0
    fit_note: str = ""
    estimate_source: str = "llm_estimate"
    estimate_disclaimer: str = (
        "Estimated study hours only; not measured or guaranteed learning time."
    )
    confidence: str = "Medium"
    warnings: list[str] = Field(default_factory=list)
    model: str | None = None
    source: str = "template"
    saved: bool = False
    existing_roadmap_id: str | None = None


class SkillRoadmapSave(CamelModel):
    skill_name: str = Field(min_length=1, max_length=120)
    draft: SkillRoadmapDraft
    replace: bool = False
    hours_per_week: float | None = Field(default=None, gt=0, le=80)
    target_date: str | None = None


class LearningLinkRead(CamelModel):
    id: str
    title: str
    url: str
    provider: str | None = None
    level: str | None = None
    cost: str | None = None
    kind: str | None = None
    source: str | None = None
    duration: str | None = None
    last_checked: str | None = None
    checked: bool = False


class RoadmapTaskRead(CamelModel):
    id: str
    gap_id: str | None = None
    prerequisite_gap_id: str | None = None
    phase: str
    order_index: int
    title: str
    topic: str = ""
    exercise: str = ""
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
    estimate_source: str = "llm_estimate"
    evidence_link: str | None = None
    note: str = ""
    find_more_used: bool = False
    links: list[LearningLinkRead] = Field(default_factory=list)
    resource_note: str = ""
    suggested_search: str = ""


class RoadmapRead(CamelModel):
    id: str
    user_id: str
    job_id: str
    job_title: str = ""
    company: str = ""
    skill_name: str | None = None
    gap_id: str | None = None
    version: int
    summary: str
    change_note: str = ""
    total_hours: float | None = None
    hours_per_week: float | None = None
    target_date: str | None = None
    saved: bool = True
    model: str | None = None
    estimate_source: str = "llm_estimate"
    phases: list[SkillRoadmapPhaseDraft] = Field(default_factory=list)
    created_at: datetime
    tasks: list[RoadmapTaskRead] = Field(default_factory=list)


class RoadmapCreated(CamelModel):
    roadmap_id: str
    version: int
    saved: bool = True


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
    resource_note: str = ""
    suggested_search: str = ""
