"""Rule-first validation for a single-skill roadmap draft.

The LLM may choose the teaching sequence, but Python checks that the draft
still describes exactly one skill, has 3-4 phases, carries labelled positive
hour estimates, does not invent statistics or job titles, and only shows URLs
that the link search actually returned.
"""

from __future__ import annotations

import re
from typing import Any

from app.services.skills import canonical_skill, skill_key

RESOURCE_MISSING = "No verified resource found"
ESTIMATE_SOURCES = {"llm_estimate", "template_estimate"}
_ROLE_WORDS = (
    "engineer|developer|analyst|scientist|manager|designer|specialist|"
    "consultant|architect|administrator|technician|coordinator|director"
)
_ROLE_AT_COMPANY = re.compile(
    rf"\b(?:{_ROLE_WORDS})\s+(?:at|@)\s+([A-Z][\w&.\-]*(?:\s+[A-Z][\w&.\-]*)*)"
)
_PERCENT = re.compile(r"(\d+(?:\.\d+)?)\s*%\s*(?:of|demand|postings|listings)", re.I)
_COUNT = re.compile(r"(\d[\d,]*)\s+(?:postings|listings)", re.I)


def _numbers_in(text: str) -> set[int]:
    return {int(value.replace(",", "")) for value in re.findall(r"\d[\d,]*", text)}


def _unsupported_numbers(text: str, gap: dict[str, Any]) -> list[str]:
    """Return invented percentages/counts quoted in ``text``."""
    issues: list[str] = []
    allowed_pct = (
        {round(float(gap["demand_pct"]))} if gap.get("demand_pct") is not None else set()
    )
    for raw in _PERCENT.findall(text or ""):
        if round(float(raw)) not in allowed_pct:
            issues.append(f"Unsupported demand percentage '{raw}%'.")
    citation_numbers = _numbers_in(str(gap.get("demand_citation") or ""))
    for raw in _COUNT.findall(text or ""):
        if int(raw.replace(",", "")) not in citation_numbers:
            issues.append(f"Unsupported posting count '{raw}'.")
    return issues


def _check_labels(
    label: str,
    hours: Any,
    estimate_source: str,
    *,
    blocking: list[str],
) -> None:
    if hours is None or float(hours) <= 0:
        blocking.append(f"{label} needs a positive hour estimate.")
    if estimate_source not in ESTIMATE_SOURCES:
        blocking.append(
            f"{label} hours must be labelled llm_estimate or template_estimate."
        )


def validate_roadmap(
    draft: dict[str, Any],
    *,
    gap: dict[str, Any],
    job_title: str,
    company: str,
    allowed_urls: set[str] | None = None,
) -> dict[str, Any]:
    """Validate one draft. ``blocking`` issues require a template fallback."""
    blocking: list[str] = []
    warnings: list[str] = []

    expected = canonical_skill(str(gap.get("skill") or ""))
    actual = canonical_skill(str(draft.get("skill") or ""))
    if not actual or skill_key(actual) != skill_key(expected):
        blocking.append("The roadmap must target exactly the selected skill.")
    if draft.get("job_title") and draft["job_title"] != job_title:
        blocking.append("The draft states a job title that does not match the selected job.")
    if draft.get("company") and draft["company"] != company:
        blocking.append("The draft states a company that does not match the selected job.")
    if draft.get("priority") and draft["priority"] != gap.get("priority"):
        blocking.append("The draft changed the gap priority computed by Python.")
    if draft.get("current_level") and draft["current_level"] != (
        gap.get("current_level") or "None"
    ):
        blocking.append("The draft changed the current skill level computed by Python.")
    if draft.get("target_level") and draft["target_level"] != gap.get("target_level"):
        blocking.append("The draft changed the target skill level computed by Python.")
    if draft.get("demand_pct") is not None:
        expected_pct = gap.get("demand_pct")
        if expected_pct is None or round(float(draft["demand_pct"])) != round(
            float(expected_pct)
        ):
            blocking.append("The draft changed the demand statistic computed by Python.")
    if draft.get("estimate_source") not in ESTIMATE_SOURCES:
        blocking.append("The roadmap hours must be labelled llm_estimate or template_estimate.")

    phases = list(draft.get("phases") or [])
    if not 3 <= len(phases) <= 4:
        blocking.append("A skill roadmap needs 3-4 phases.")

    allowed_urls = allowed_urls or set()
    task_count = 0
    for phase in phases:
        phase_name = str(phase.get("title") or "phase")
        if not str(phase.get("objective") or "").strip():
            blocking.append(f"Phase '{phase_name}' needs an objective.")
        if not str(phase.get("project") or "").strip():
            blocking.append(f"Phase '{phase_name}' needs a project.")
        if not str(phase.get("milestone") or "").strip():
            blocking.append(f"Phase '{phase_name}' needs a milestone.")
        _check_labels(
            f"Phase '{phase_name}'",
            phase.get("est_hours"),
            draft.get("estimate_source") or "",
            blocking=blocking,
        )
        tasks = list(phase.get("tasks") or [])
        if not tasks:
            blocking.append(f"Phase '{phase_name}' needs at least one task.")
        for task in tasks:
            task_count += 1
            title = str(task.get("title") or "task")
            if not str(task.get("topic") or "").strip():
                blocking.append(f"Task '{title}' needs a topic.")
            _check_labels(
                f"Task '{title}'",
                task.get("est_hours"),
                str(
                    task.get("estimate_source")
                    or draft.get("estimate_source")
                    or ""
                ),
                blocking=blocking,
            )
            task_gap = task.get("gap_id")
            if task_gap and gap.get("gap_id") and task_gap != gap["gap_id"]:
                blocking.append(f"Task '{title}' belongs to a different gap.")
            links = list(task.get("links") or [])
            for link in links:
                url = str(link.get("url") or "")
                if url not in allowed_urls:
                    blocking.append(
                        f"Task '{title}' shows a URL that the search did not return."
                    )
                if not url.lower().startswith(("http://", "https://")):
                    blocking.append(f"Task '{title}' has a broken link URL.")
                if not link.get("checked"):
                    blocking.append(f"Task '{title}' has a link that failed check_link.")
            if not links and not str(task.get("resource_note") or "").strip():
                warnings.append(
                    f"Task '{title}' has {RESOURCE_MISSING}; a suggested search phrase is shown."
                )

            for field in ("title", "topic", "exercise", "milestone", "advice"):
                for issue in _unsupported_numbers(str(task.get(field) or ""), gap):
                    blocking.append(f"Task '{title}': {issue}")

        for field in ("objective", "project", "milestone"):
            for issue in _unsupported_numbers(str(phase.get(field) or ""), gap):
                blocking.append(f"Phase '{phase_name}': {issue}")

    if task_count == 0:
        blocking.append("The roadmap has no tasks.")

    for issue in _unsupported_numbers(str(draft.get("overview") or ""), gap):
        blocking.append(f"Overview: {issue}")

    text = " ".join(
        str(draft.get(field) or "")
        for field in ("overview", "job_title", "company")
    ) + " " + " ".join(
        str(value)
        for phase in phases
        for value in (
            phase.get("objective"),
            phase.get("project"),
            phase.get("milestone"),
        )
    )
    for captured in _ROLE_AT_COMPANY.findall(text):
        if company and company.lower() not in captured.lower():
            warnings.append(
                f"A different job title at '{captured}' is mentioned; verify it is not invented."
            )

    confidence = "Low" if blocking else ("Medium" if warnings else "High")
    return {
        "confidence": confidence,
        "issues": list(dict.fromkeys([*blocking, *warnings])),
        "blocking": list(dict.fromkeys(blocking)),
        "warnings": list(dict.fromkeys(warnings)),
        "taskCount": task_count,
        "valid": not blocking,
    }
