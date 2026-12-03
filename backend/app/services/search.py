"""Job discovery: live provider when configured, saved demo run otherwise."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit, urlunsplit

import httpx

from app.core.config import Settings, get_settings
from app.services.skills import canonical_skill, skills_in_text

DATA_FILE = Path(__file__).resolve().parents[1] / "data" / "demo_postings.json"

_QUERIES = {
    "ai-ml": "junior AI engineer OR machine learning engineer internship Malaysia",
    "data-analyst": "junior data analyst OR business intelligence analyst Malaysia",
}
_SEARCH_DOMAINS = [
    "jobstreet.com.my",
    "my.jobstreet.com",
    "linkedin.com",
    "glassdoor.com",
]


@dataclass
class DiscoveryResult:
    postings: list[dict[str, Any]]
    provider: str
    by_fixture: bool
    searched_at: str
    warnings: list[str] = field(default_factory=list)


def _canonical_url(url: str) -> str:
    try:
        parts = urlsplit(url.strip())
        path = parts.path.rstrip("/")
        return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), path, "", ""))
    except Exception:  # noqa: BLE001
        return url.strip().lower()


def dedupe_postings(postings: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen_urls: set[str] = set()
    seen_keys: set[str] = set()
    unique: list[dict[str, Any]] = []

    for posting in postings:
        url_key = _canonical_url(str(posting.get("originalUrl", "")))
        key = (
            str(posting.get("company", "")).strip().lower()
            + "|"
            + str(posting.get("title", "")).strip().lower()
            + "|"
            + str(posting.get("location", "")).strip().lower()
        )
        if url_key in seen_urls or key in seen_keys:
            continue
        seen_urls.add(url_key)
        seen_keys.add(key)
        unique.append(posting)
    return unique


def load_demo_postings(role_family: str) -> list[dict[str, Any]]:
    with DATA_FILE.open(encoding="utf-8") as handle:
        postings = json.load(handle)
    return [posting for posting in postings if posting["roleFamily"] == role_family]


def _guess_company(title: str) -> str:
    parts = re.split(r"\s+(?:at|@|-|–|\|)\s+", title, maxsplit=1)
    return parts[1].strip()[:120] if len(parts) == 2 else "See original posting"


async def _tavily_search(settings: Settings, role_family: str) -> list[dict[str, Any]]:
    query = _QUERIES.get(role_family, role_family)
    async with httpx.AsyncClient(timeout=25) as client:
        response = await client.post(
            "https://api.tavily.com/search",
            json={
                "api_key": settings.search_api_key,
                "query": query,
                "max_results": 20,
                "search_depth": "advanced",
                "include_domains": _SEARCH_DOMAINS,
            },
        )
        response.raise_for_status()
        payload = response.json()

    postings: list[dict[str, Any]] = []
    for index, result in enumerate(payload.get("results", [])):
        content = str(result.get("content", ""))
        skills = skills_in_text(content)
        if not skills:
            continue
        title = str(result.get("title", "")).split("|")[0].strip()[:200] or "Untitled posting"
        postings.append(
            {
                "id": f"live-{index + 1}",
                "company": _guess_company(title),
                "title": title,
                "roleFamily": role_family,
                "location": "Malaysia",
                "experienceLevel": "Entry level (from search snippet)",
                "source": "Live Web Search",
                "dateFound": date.today().isoformat(),
                "originalUrl": str(result.get("url", "")),
                "validationStatus": "Unverified / Snippet only",
                "description": content[:1200],
                "requirements": [
                    {"skill": skill, "type": "required"} for skill in skills[:8]
                ],
            }
        )
    return postings


async def discover_postings(role_family: str) -> DiscoveryResult:
    settings = get_settings()
    today = date.today().isoformat()

    if settings.search_api_key:
        try:
            live = dedupe_postings(await _tavily_search(settings, role_family))
            if live:
                return DiscoveryResult(
                    postings=live,
                    provider=f"{settings.search_provider} live search",
                    by_fixture=False,
                    searched_at=today,
                    warnings=[
                        "Live results come from search snippets and are marked unverified until the original posting is opened.",
                    ],
                )
        except Exception as exc:  # noqa: BLE001 - fall back to the saved run
            fallback = dedupe_postings(load_demo_postings(role_family))
            return DiscoveryResult(
                postings=fallback,
                provider="Saved run (fallback)",
                by_fixture=True,
                searched_at=today,
                warnings=[f"Live search failed ({exc}). Showing the saved run instead."],
            )

    return DiscoveryResult(
        postings=dedupe_postings(load_demo_postings(role_family)),
        provider="Saved run (fixture)",
        by_fixture=True,
        searched_at=today,
        warnings=[
            "No search API key configured. Showing the saved run of the last successful search; "
            "dates are the original retrieval dates."
        ],
    )


def normalise_requirements(posting: dict[str, Any]) -> list[dict[str, str]]:
    seen: set[str] = set()
    requirements: list[dict[str, str]] = []
    for requirement in posting.get("requirements", []):
        skill = canonical_skill(str(requirement.get("skill", "")))
        if not skill or skill.lower() in seen:
            continue
        seen.add(skill.lower())
        req_type = "preferred" if str(requirement.get("type")) == "preferred" else "required"
        requirements.append({"skill": skill, "type": req_type})
    return requirements
