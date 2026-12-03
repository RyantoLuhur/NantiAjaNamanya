"""Pydantic output contracts for each LLM agent.

Numeric fields are deliberately absent: agents may quote numbers that Python
computed, but they cannot return a score, percentage or duration that the
system will trust.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class SkillNote(BaseModel):
    skill: str
    evidence_type: str = "CV mention"
    confidence: Literal["Low", "Medium", "High"] = "Low"
    rationale: str = ""


class CurriculumNote(BaseModel):
    requirement: str
    course_name: str | None = None
    year: str | None = None
    status: Literal[
        "Covered",
        "Scheduled for a later year",
        "Unclear",
        "Not found in the provided curriculum",
    ] = "Unclear"
    rationale: str = ""


class ProfileAnalysisOutput(BaseModel):
    """Profile Analyst: CV-only or CV + curriculum."""

    mode: Literal["cv_only", "cv_curriculum"]
    summary: str
    skills: list[SkillNote] = Field(default_factory=list)
    curriculum_notes: list[CurriculumNote] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class MarketObservation(BaseModel):
    topic: str
    detail: str
    evidence: str = ""


class MarketIntelligenceOutput(BaseModel):
    """Market Intelligence: analysis only; numbers stay in Python."""

    summary: str
    observations: list[MarketObservation] = Field(default_factory=list)
    risks: list[str] = Field(default_factory=list)
    source_notes: list[str] = Field(default_factory=list)


class CoachStep(BaseModel):
    focus: str
    action: str
    why: str = ""
    evidence: str = ""


class CareerCoachOutput(BaseModel):
    """Career Coach: roadmap advice grounded in Python-computed gaps."""

    headline: str
    advice: list[CoachStep] = Field(default_factory=list)
    next_project: str = ""
    warnings: list[str] = Field(default_factory=list)


class SkillRoadmapLinkCandidate(BaseModel):
    title: str = ""
    url: str = ""


class SkillRoadmapTaskOutput(BaseModel):
    """One topic inside a single-skill roadmap. Hours are LLM estimates."""

    title: str
    topic: str = ""
    exercise: str = ""
    milestone: str = ""
    advice: str = ""
    est_hours: float = Field(gt=0, le=200)
    links: list[SkillRoadmapLinkCandidate] = Field(default_factory=list)


class SkillRoadmapPhaseOutput(BaseModel):
    title: str
    objective: str = ""
    project: str = ""
    milestone: str = ""
    est_hours: float = Field(gt=0, le=400)
    tasks: list[SkillRoadmapTaskOutput] = Field(default_factory=list)


class SkillRoadmapOutput(BaseModel):
    """Career Coach: one selected skill, 3-4 phases, LLM hour estimates.

    This is the one place where the LLM may propose hour estimates. Python
    labels them, sums them, validates them and never treats them as measured.
    """

    skill: str
    overview: str = ""
    phases: list[SkillRoadmapPhaseOutput] = Field(default_factory=list)


class EvidenceValidationOutput(BaseModel):
    """LLM opinion for ambiguous validator cases only."""

    decision: Literal["pass", "retry", "warn"] = "warn"
    confidence: Literal["Low", "Medium", "High"] = "Low"
    issues: list[str] = Field(default_factory=list)
    notes: str = ""
