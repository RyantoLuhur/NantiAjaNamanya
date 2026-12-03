"""Deterministic scoring, demand statistics and gap priority."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Iterable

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


def score_requirements(requirements: Iterable[Any], user_skills: Iterable[Any]) -> MatchResult:
    """requirements: objects/dicts with skill_name + requirement_type; skills: DB UserSkill."""
    by_key = {skill_key(getattr(skill, "skill_name", "")): skill for skill in user_skills}

    total_weight = 0.0
    earned = 0.0
    result = MatchResult(score=0)

    for requirement in requirements:
        skill_name = getattr(requirement, "skill_name", None) or requirement["skill"]
        req_type = getattr(requirement, "requirement_type", None) or requirement["type"]
        weight = 1.0 if req_type == "required" else 0.5
        total_weight += weight

        skill = by_key.get(skill_key(skill_name))
        if skill is None or level_index(skill.level) == 0:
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
    """Percentage of valid postings that mention each skill."""
    rows = [list(requirements) for requirements in requirements_by_posting]
    total = len(rows)
    if total == 0:
        return []

    counts: dict[str, int] = {}
    display: dict[str, str] = {}
    for requirements in rows:
        seen: set[str] = set()
        for requirement in requirements:
            name = getattr(requirement, "skill_name", None) or requirement["skill"]
            key = skill_key(name)
            if key in seen:
                continue
            seen.add(key)
            counts[key] = counts.get(key, 0) + 1
            display.setdefault(key, name)

    stats = [
        {
            "skill": display[key],
            "listingCount": count,
            "demandPct": round((count / total) * 100),
        }
        for key, count in counts.items()
    ]
    stats.sort(key=lambda row: (-row["demandPct"], row["skill"]))
    return stats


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
