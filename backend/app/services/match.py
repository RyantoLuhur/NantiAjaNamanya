"""Deterministic scoring, demand statistics and gap priority."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Iterable

from app.services.coverage import COVERED, SCHEDULED, classify_coverage
from app.services.fairness import scoring_record
from app.services.skills import (
    level_factor,
    level_index,
    skill_key,
    target_level_for,
)


@dataclass
class MatchResult:
    score: int
    matched: list[str] = field(default_factory=list)
    unconfirmed: list[str] = field(default_factory=list)
    missing: list[str] = field(default_factory=list)


def score_requirements(
    requirements: Iterable[Any],
    user_skills: Iterable[Any],
    courses: Iterable[Any] | None = None,
    study_year: str | None = None,
) -> MatchResult:
    """requirements: objects/dicts with skill_name + requirement_type; skills: DB UserSkill.

    Courses are not proof of a skill, but a matching course title means the
    requirement is covered by coursework rather than genuinely missing.
    """
    by_key = {skill_key(getattr(skill, "skill_name", "")): skill for skill in user_skills}
    course_list = list(courses) if courses is not None else []

    total_weight = 0.0
    earned = 0.0
    result = MatchResult(score=0)

    for requirement in requirements:
        clean = scoring_record(requirement)
        skill_name = clean["skill"]
        req_type = clean["type"]
        weight = 1.0 if req_type == "required" else 0.5
        total_weight += weight

        skill = by_key.get(skill_key(skill_name))
        kind = clean["kind"]

        if kind in {"credential", "license"}:
            # Binary: the user either has the credential or does not.
            if skill is not None and level_index(skill.level) > 0:
                result.matched.append(skill_name)
                earned += weight
            else:
                result.missing.append(skill_name)
            continue

        if kind in {"experience", "language"}:
            target = level_index(clean["level_hint"]) if clean["level_hint"] else 0
            if skill is None:
                result.missing.append(skill_name)
            elif target and level_index(skill.level) < target:
                result.unconfirmed.append(skill_name)
                earned += weight * 0.4
            else:
                result.unconfirmed.append(skill_name)
                earned += weight * 0.4
            continue

        if skill is None or level_index(skill.level) == 0:
            coverage = classify_coverage(skill_name, course_list, study_year) if course_list else None
            if coverage and coverage.status in {COVERED, SCHEDULED}:
                result.unconfirmed.append(skill_name)
                earned += weight * 0.4
            else:
                result.missing.append(skill_name)
            continue

        if skill.confidence == "Low":
            result.unconfirmed.append(skill_name)
            earned += weight * 0.4
        else:
            result.matched.append(skill_name)
            earned += weight * max(level_factor(skill.level), 0.4)

    if total_weight:
        result.score = round((earned / total_weight) * 100)
    return result


def valid_postings(postings: Iterable[Any]) -> list[Any]:
    return [
        posting
        for posting in postings
        if getattr(posting, "retrieval_status", "Verified active") == "Verified active"
    ]


def demand_stats(requirements_by_posting: Iterable[list[Any]]) -> list[dict[str, Any]]:
    """Percentage of valid postings that mention each skill (Pandas-backed)."""
    from app.tools import analyze_skill_demand

    return analyze_skill_demand(requirements_by_posting)


def compute_gap_priority(
    demand_pct: float | None,
    requirement_type: str,
    current_level: str | None,
    target_level: str | None,
) -> tuple[str, float, str]:
    """Returns (priority, score, reason). Priority = demand x weight x gap size."""
    demand = (demand_pct / 100) if demand_pct is not None else 0.3
    weight = 1.0 if requirement_type == "required" else 0.5
    target = target_level or target_level_for(requirement_type)
    gap = max(level_index(target) - level_index(current_level), 1)
    score = demand * weight * gap

    if score >= 0.45:
        priority = "High"
    elif score >= 0.25:
        priority = "Medium"
    else:
        priority = "Low"

    demand_text = f"{round(demand_pct)}% demand" if demand_pct is not None else "no demand sample"
    reason = (
        f"{demand_text} x {requirement_type} weight x {gap}-level gap "
        f"({current_level or 'None'} to {target}) = {score:.2f}"
    )
    return priority, score, reason
