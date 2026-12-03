"""LangChain tools exposed to the LLM agents.

Each tool is a thin, JSON-friendly wrapper around the deterministic Python
functions, so an agent can search, extract, deduplicate, score and map coverage
without being able to invent any number.
"""

from __future__ import annotations

import asyncio
import json
from types import SimpleNamespace
from typing import Any

from langchain_core.tools import tool

from app.services.links import find_learning_links
from app.services.search import discover_postings
from app.tools import (
    analyze_skill_demand,
    calculate_job_match,
    classify_coverage,
    deduplicate_job_listings,
    extract_job_requirements,
)


def _loads(value: str) -> Any:
    return json.loads(value) if value else []


@tool
def search_job_listings(role_family: str) -> list[dict[str, Any]]:
    """Live/saved job search for any role family or user-defined role."""
    result = asyncio.run(discover_postings(role_family))
    return [
        {
            "company": posting.get("company"),
            "title": posting.get("title"),
            "location": posting.get("location"),
            "originalUrl": posting.get("originalUrl"),
            "requirements": extract_job_requirements(posting),
            "validationStatus": posting.get("validationStatus"),
        }
        for posting in result.postings[:20]
    ]


@tool
def extract_requirements(posting_json: str) -> list[dict[str, str]]:
    """Normalise and de-duplicate requirements from one posting JSON object."""
    return extract_job_requirements(_loads(posting_json))


@tool
def deduplicate_listings(postings_json: str) -> list[dict[str, Any]]:
    """Deduplicate a JSON list of postings by URL / company+title+location."""
    return list(deduplicate_job_listings(_loads(postings_json)))


@tool
def match_skills(requirements_json: str, skills_json: str) -> dict[str, Any]:
    """Score requirements against confirmed skills. Score is Python-computed."""
    requirements = _loads(requirements_json)
    skills = [
        SimpleNamespace(
            skill_name=item.get("skill") or item.get("name"),
            level=item.get("level") or "Beginner",
            confidence=item.get("confidence") or "Low",
        )
        for item in _loads(skills_json)
    ]
    result = calculate_job_match(requirements, skills)
    return {
        "score": result.score,
        "matched": result.matched,
        "unconfirmed": result.unconfirmed,
        "missing": result.missing,
    }


@tool
def skill_demand(requirements_by_posting_json: str) -> list[dict[str, Any]]:
    """Pandas demand share from a JSON list of requirement lists."""
    return analyze_skill_demand(_loads(requirements_by_posting_json))


@tool
def curriculum_coverage(
    skill: str, courses_json: str, current_year: str = ""
) -> dict[str, Any]:
    """Classify one skill against course titles + years (4 statuses)."""
    coverage = classify_coverage(
        {"skill": skill, "courses": _loads(courses_json)}, current_year or None
    )
    return {
        "status": coverage.status,
        "confidence": coverage.confidence,
        "courseName": coverage.course_name,
        "year": coverage.year,
        "reason": coverage.reason,
    }


@tool
def learning_links(skill: str, level: str = "", topic: str = "") -> list[dict[str, Any]]:
    """Up to five ranked YouTube/web learning links for one skill or topic."""
    return find_learning_links(skill, level=level or None, topic=topic or None, limit=5)


AGENT_TOOLS = [
    search_job_listings,
    extract_requirements,
    deduplicate_listings,
    match_skills,
    skill_demand,
    curriculum_coverage,
    learning_links,
]

MARKET_TOOLS = [
    search_job_listings,
    extract_requirements,
    deduplicate_listings,
    match_skills,
    skill_demand,
]

PROFILE_TOOLS = [curriculum_coverage]
COACH_TOOLS = [learning_links, curriculum_coverage]
