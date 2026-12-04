"""Fair-scoring guardrails.

Scores describe skills only. Protected attributes must never enter matching,
demand statistics, gap priority or ranking, even if a client sends them.
"""

from __future__ import annotations

from typing import Any, Mapping

PROTECTED_ATTRIBUTES = frozenset(
    {
        "age",
        "birth_date",
        "birthdate",
        "citizenship",
        "date_of_birth",
        "disability",
        "ethnicity",
        "gender",
        "marital_status",
        "nationality",
        "race",
        "religion",
        "sex",
        "sexual_orientation",
    }
)


def protected_attributes_in(payload: Mapping[str, Any] | Any) -> list[str]:
    """Return protected keys present in a mapping (for tests/audit only)."""
    if not isinstance(payload, Mapping):
        return []
    return sorted(
        str(key)
        for key in payload
        if str(key).strip().lower().replace("-", "_") in PROTECTED_ATTRIBUTES
    )


def strip_protected_attributes(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Return a copy of ``payload`` with all protected attributes removed."""
    return {
        key: value
        for key, value in payload.items()
        if str(key).strip().lower().replace("-", "_") not in PROTECTED_ATTRIBUTES
    }


def scoring_record(requirement: Any) -> dict[str, str]:
    """Project a requirement onto the fields scoring may consume."""
    skill = getattr(requirement, "skill_name", None)
    req_type = getattr(requirement, "requirement_type", None)
    kind = getattr(requirement, "kind", None)
    level_hint = getattr(requirement, "level_hint", None)
    if isinstance(requirement, Mapping):
        skill = skill or requirement.get("skill") or requirement.get("skill_name")
        req_type = req_type or requirement.get("type") or requirement.get("requirement_type")
        kind = kind or requirement.get("kind") or requirement.get("requirement_kind")
        level_hint = level_hint or requirement.get("level_hint")
    return {
        "skill": str(skill or ""),
        "type": str(req_type or "required"),
        "kind": str(kind or "skill").lower(),
        "level_hint": str(level_hint or "").lower() or None,
    }
