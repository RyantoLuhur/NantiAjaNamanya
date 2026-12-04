"""Curriculum coverage from course titles + years (no descriptions required)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

COVERED = "Covered"
SCHEDULED = "Scheduled for a later year"
NOT_FOUND = "Not found in the provided curriculum"
UNCLEAR = "Unclear"

# skill key -> title keywords, ordered from strongest signal to broadest.
_KEYWORDS: dict[str, list[str]] = {
    "sql": ["sql", "database", "data management"],
    "fastapi": ["fastapi", "web service", "api", "deployment", "mlops", "serving"],
    "docker": ["docker", "container", "mlops", "devops", "deployment"],
    "kubernetes": ["kubernetes", "container orchestration", "cloud native", "devops"],
    "cloud deployment basics": ["cloud", "aws", "azure", "gcp", "distributed"],
    "mlops": ["mlops", "machine learning operations", "deployment", "devops"],
    "python": ["python", "programming", "computing"],
    "scikit-learn": ["machine learning", "data mining", "artificial intelligence", "ai"],
    "pytorch": ["deep learning", "neural network", "machine learning", "artificial intelligence"],
    "statistics": ["statistic", "probability", "data analysis"],
    "data visualization": ["visualization", "visualisation", "data analytics", "dashboard"],
    "power bi": ["power bi", "business intelligence", "visualization", "dashboard"],
    "tableau": ["tableau", "business intelligence", "visualization"],
    "excel": ["spreadsheet", "excel", "business analytics"],
    "a/b testing": ["experiment", "a/b", "statistics", "data analysis"],
    "git": ["git", "version control", "software engineering", "programming"],
    "linux cli": ["linux", "operating system", "unix", "command line"],
    "communication": ["communication", "business", "professional", "management"],
}


@dataclass
class Coverage:
    status: str
    confidence: str
    course_id: str | None = None
    course_name: str | None = None
    year: str | None = None
    reason: str = ""


def _norm(value: str) -> str:
    return re.sub(r"\s+", " ", value or "").strip().lower()


def year_number(year: str | None) -> int:
    if not year:
        return 0
    digits = re.sub(r"\D", "", year)
    return int(digits) if digits else 0


def find_course(courses: list[Any], skill: str) -> Any | None:
    key = _norm(skill)
    keywords = _KEYWORDS.get(key)
    if keywords is None:
        keywords = [word for word in re.split(r"[^a-z0-9]+", key) if len(word) > 2]

    best: tuple[int, Any] | None = None
    for course in courses:
        title = _norm(getattr(course, "name", ""))
        for strength, keyword in enumerate(keywords):
            if keyword and keyword in title:
                score = len(keywords) - strength
                if best is None or score > best[0]:
                    best = (score, course)
                break
    return best[1] if best else None


def _names_skill(course: Any, skill: str) -> bool:
    title = _norm(getattr(course, "name", ""))
    key = _norm(skill)
    if key in title:
        return True
    keywords = _KEYWORDS.get(key, [])
    return bool(keywords and keywords[0] in title)


def classify_coverage(
    skill: str, courses: list[Any], study_year: str | None
) -> Coverage:
    if not courses:
        return Coverage(
            status=NOT_FOUND,
            confidence="Low",
            reason="No curriculum was provided, so coverage cannot be claimed.",
        )

    course = find_course(courses, skill)
    if course is None:
        return Coverage(
            status=NOT_FOUND,
            confidence="Low",
            reason=(
                f"No course title in the uploaded curriculum matched “{skill}”. "
                "This means not found in this upload, not that the programme does not teach it."
            ),
        )

    year = getattr(course, "year", None)
    name = getattr(course, "name", "")
    later = bool(study_year) and year_number(year) > year_number(study_year)

    if later:
        return Coverage(
            status=SCHEDULED,
            confidence="Medium",
            course_id=getattr(course, "id", None),
            course_name=name,
            year=year,
            reason=(
                f"“{name}” ({year}) comes after your current year. "
                "It is scheduled, not an urgent gap."
            ),
        )

    if _names_skill(course, skill):
        return Coverage(
            status=COVERED,
            confidence="Medium",
            course_id=getattr(course, "id", None),
            course_name=name,
            year=year,
            reason=(
                f"Title match: “{name}” ({year}). The title confirms the topic, "
                "but not your level; confirm it or link a project."
            ),
        )

    return Coverage(
        status=UNCLEAR,
        confidence="Low",
        course_id=getattr(course, "id", None),
        course_name=name,
        year=year,
        reason=(
            f"Related title only: “{name}” ({year}) does not name {skill}. "
            "Marked unclear rather than covered."
        ),
    )
