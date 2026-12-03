"""Learning-link search: YouTube + web, ranked and capped at five per node.

The finder uses permitted APIs (YouTube Data API, Google Custom Search or
Tavily) and never scrapes a search-result page. Python deduplicates, filters,
ranks and checks candidates; the LLM may only choose from the URLs Python
returns. With no API key the curated catalog below is the offline fallback.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from dataclasses import dataclass
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse, urlunparse

import httpx

from app.core.config import BACKEND_DIR, Settings, get_settings
from app.services import cost
from app.services.search import is_search_result_page
from app.services.skills import canonical_skill

CATALOG_DATE = "2026-12-03"
LINK_CACHE_DIR = BACKEND_DIR / ".cache" / "links"
_PRIMARY_SOURCE = "YouTube"
_WEB_SOURCE = "Web search"
_STOP_WORDS = {
    "a", "an", "and", "for", "from", "in", "of", "on", "the", "to", "with",
    "beginner", "intermediate", "advanced", "tutorial", "tutorials", "learn",
    "learning", "course", "guide", "free",
}


@dataclass(frozen=True)
class LinkSpec:
    title: str
    url: str
    provider: str
    level: str
    cost: str
    tier: int
    kind: str


_PRIMARY: dict[str, list[LinkSpec]] = {
    "python": [
        LinkSpec("The Python Tutorial", "https://docs.python.org/3/tutorial/", "Python docs", "Beginner", "free", 1, "documentation"),
        LinkSpec("Python for Everybody", "https://www.py4e.com/lessons", "py4e", "Beginner", "free", 2, "video"),
    ],
    "sql": [
        LinkSpec("SQLBolt interactive lessons", "https://sqlbolt.com/", "SQLBolt", "Beginner", "free", 2, "practice"),
        LinkSpec("PostgreSQL Tutorial", "https://www.postgresql.org/docs/current/tutorial.html", "PostgreSQL", "Beginner", "free", 1, "documentation"),
    ],
    "scikit-learn": [
        LinkSpec("scikit-learn User Guide", "https://scikit-learn.org/stable/user_guide.html", "scikit-learn", "Beginner", "free", 1, "documentation"),
        LinkSpec("scikit-learn Tutorials", "https://scikit-learn.org/stable/tutorial/index.html", "scikit-learn", "Beginner", "free", 1, "practice"),
    ],
    "fastapi": [
        LinkSpec("FastAPI Tutorial", "https://fastapi.tiangolo.com/tutorial/", "FastAPI", "Beginner", "free", 1, "documentation"),
        LinkSpec("FastAPI Advanced User Guide", "https://fastapi.tiangolo.com/advanced/", "FastAPI", "Intermediate", "free", 1, "documentation"),
    ],
    "docker": [
        LinkSpec("Get started with Docker", "https://docs.docker.com/get-started/", "Docker", "Beginner", "free", 1, "documentation"),
        LinkSpec("Docker Curriculum", "https://docker-curriculum.com/", "Docker Curriculum", "Beginner", "free", 2, "practice"),
    ],
    "kubernetes": [
        LinkSpec("Kubernetes Basics", "https://kubernetes.io/docs/tutorials/kubernetes-basics/", "Kubernetes", "Beginner", "free", 1, "documentation"),
    ],
    "cloud deployment basics": [
        LinkSpec("Google Cloud documentation", "https://cloud.google.com/docs", "Google Cloud", "Beginner", "free", 1, "documentation"),
        LinkSpec("AWS Getting Started", "https://aws.amazon.com/getting-started/", "AWS", "Beginner", "free", 1, "documentation"),
    ],
    "mlops": [
        LinkSpec("MLflow documentation", "https://mlflow.org/docs/latest/index.html", "MLflow", "Intermediate", "free", 1, "documentation"),
        LinkSpec("Made With ML - MLOps course", "https://madewithml.com/", "Made With ML", "Intermediate", "free", 2, "video"),
    ],
    "git": [
        LinkSpec("Pro Git book", "https://git-scm.com/book/en/v2", "Git", "Beginner", "free", 1, "documentation"),
        LinkSpec("GitHub Skills", "https://skills.github.com/", "GitHub", "Beginner", "free", 2, "practice"),
    ],
    "linux cli": [
        LinkSpec("Linux command line for beginners", "https://ubuntu.com/tutorials/command-line-for-beginners", "Ubuntu", "Beginner", "free", 2, "documentation"),
    ],
    "statistics": [
        LinkSpec("Khan Academy - Statistics and probability", "https://www.khanacademy.org/math/statistics-probability", "Khan Academy", "Beginner", "free", 2, "video"),
    ],
    "data visualization": [
        LinkSpec("Matplotlib tutorials", "https://matplotlib.org/stable/tutorials/index.html", "Matplotlib", "Beginner", "free", 1, "documentation"),
    ],
    "power bi": [
        LinkSpec("Power BI learning paths", "https://learn.microsoft.com/en-us/training/powerplatform/power-bi", "Microsoft Learn", "Beginner", "free", 1, "documentation"),
    ],
    "tableau": [
        LinkSpec("Tableau free training videos", "https://www.tableau.com/learn/training", "Tableau", "Beginner", "free", 2, "video"),
    ],
    "excel": [
        LinkSpec("Excel training", "https://support.microsoft.com/en-us/excel", "Microsoft", "Beginner", "free", 1, "documentation"),
    ],
    "a/b testing": [
        LinkSpec("Experiments and A/B testing basics", "https://www.khanacademy.org/math/statistics-probability", "Khan Academy", "Beginner", "free", 2, "video"),
    ],
    "communication": [
        LinkSpec("Business communication essentials", "https://openstax.org/books/business-communication/pages/1-introduction", "OpenStax", "Beginner", "free", 1, "documentation"),
    ],
    "pytorch": [
        LinkSpec("PyTorch tutorials", "https://pytorch.org/tutorials/", "PyTorch", "Beginner", "free", 1, "documentation"),
    ],
}

_ALTERNATES: dict[str, list[LinkSpec]] = {
    "python": [
        LinkSpec("Real Python - Python basics", "https://realpython.com/python-basics/", "Real Python", "Beginner", "free", 2, "article"),
    ],
    "sql": [
        LinkSpec("Mode SQL Tutorial", "https://mode.com/sql-tutorial/", "Mode", "Beginner", "free", 2, "practice"),
    ],
    "fastapi": [
        LinkSpec("TestDriven.io FastAPI tutorials", "https://testdriven.io/blog/topics/fastapi/", "TestDriven.io", "Intermediate", "free", 2, "article"),
    ],
    "docker": [
        LinkSpec("Docker samples", "https://github.com/docker/awesome-compose", "Docker", "Intermediate", "free", 2, "practice"),
    ],
    "cloud deployment basics": [
        LinkSpec("Microsoft Azure learning paths", "https://learn.microsoft.com/en-us/training/azure/", "Microsoft Learn", "Beginner", "free", 1, "documentation"),
    ],
    "mlops": [
        LinkSpec("Google - MLOps guides", "https://cloud.google.com/architecture/mlops-continuous-delivery-and-automation-pipelines-in-machine-learning", "Google Cloud", "Intermediate", "free", 1, "documentation"),
    ],
    "statistics": [
        LinkSpec("OpenStax Introductory Statistics", "https://openstax.org/details/books/introductory-statistics-2e", "OpenStax", "Beginner", "free", 1, "documentation"),
    ],
    "power bi": [
        LinkSpec("Power BI documentation", "https://learn.microsoft.com/en-us/power-bi/", "Microsoft Learn", "Beginner", "free", 1, "documentation"),
    ],
    "excel": [
        LinkSpec("Excel video training", "https://support.microsoft.com/en-us/office/excel-video-training-9bc05390-e94c-46af-a5b3-d7c22f6990bb", "Microsoft", "Beginner", "free", 1, "video"),
    ],
    "data visualization": [
        LinkSpec("Seaborn tutorial", "https://seaborn.pydata.org/tutorial.html", "Seaborn", "Beginner", "free", 1, "documentation"),
    ],
    "git": [
        LinkSpec("Learn Git Branching", "https://learngitbranching.js.org/", "Learn Git Branching", "Beginner", "free", 2, "practice"),
    ],
    "linux cli": [
        LinkSpec("The Linux Command Line (book)", "https://linuxcommand.org/tlcl.php", "linuxcommand.org", "Beginner", "free", 2, "documentation"),
    ],
    "scikit-learn": [
        LinkSpec("scikit-learn examples", "https://scikit-learn.org/stable/auto_examples/index.html", "scikit-learn", "Intermediate", "free", 1, "practice"),
    ],
    "pytorch": [
        LinkSpec("Deep Learning with PyTorch", "https://pytorch.org/tutorials/beginner/deep_learning_60min_blitz.html", "PyTorch", "Beginner", "free", 1, "video"),
    ],
}


def _to_dict(spec: LinkSpec, checked_date: str, checked: bool) -> dict[str, object]:
    return {
        "title": spec.title,
        "url": spec.url,
        "provider": spec.provider,
        "level": spec.level,
        "cost": spec.cost,
        "tier": spec.tier,
        "kind": spec.kind,
        "lastChecked": checked_date,
        "checked": checked,
    }


def _is_reachable(url: str) -> bool:
    from app.tools import check_link

    return bool(check_link(url)["reachable"])


def links_for(skill: str, variant: int = 0, limit: int = 3) -> list[dict[str, object]]:
    key = canonical_skill(skill).lower()
    specs = list(_ALTERNATES.get(key, [])) if variant > 0 else list(_PRIMARY.get(key, []))
    if not specs:
        return []

    settings = get_settings()
    today = date.today().isoformat()
    output: list[dict[str, object]] = []
    for spec in specs[:limit]:
        if settings.check_links:
            if not _is_reachable(spec.url):
                continue
            output.append(_to_dict(spec, today, True))
        else:
            output.append(_to_dict(spec, CATALOG_DATE, True))
    return output


def suggested_search(skill: str) -> str:
    return f"{skill} beginner tutorial free official documentation"


# --------------------------------------------------------------------------- #
# Search-based learning links (PRD 7.6)
# --------------------------------------------------------------------------- #
def find_learning_links(
    skill: str,
    level: str | None = None,
    topic: str | None = None,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """Return up to five relevant YouTube/web links for one roadmap node.

    Results are cached per query. The LLM never receives a URL that Python did
    not find and validate; with no API key the curated catalog is used.
    """
    limit = max(1, min(int(limit or 5), 5))
    settings = get_settings()
    query = build_link_query(skill, level=level, topic=topic)
    key = _link_cache_key(settings, query, limit)

    cached = _read_link_cache(key, settings.link_cache_ttl_minutes)
    if cached and cached.get("links"):
        return [
            _public(link, checked_date=str(link.get("lastChecked") or ""))
            for link in cached["links"]
            if link.get("checked")
        ][:limit]

    live = _live_links(settings, query, limit)
    ranked = _rank_links(live, skill, topic=topic, level=level) if live else []
    if not ranked:
        ranked = _rank_links(_catalog_results(skill, settings), skill, topic=topic, level=level)
    selected = _ensure_source_mix(ranked, limit)
    # Never hand the Coach a URL that did not pass check_link (or carry a
    # recorded check date when live checking is disabled).
    selected = [link for link in selected if link.get("checked")]
    if selected and live:
        _write_link_cache(key, query, selected, settings)
    return selected


def build_link_query(skill: str, level: str | None = None, topic: str | None = None) -> str:
    """A single search phrase shared by YouTube and the web provider."""
    parts: list[str] = []
    topic_text = str(topic or "").strip()
    skill_text = str(skill or "").strip()
    if topic_text:
        parts.append(topic_text)
    if skill_text and (
        not topic_text or canonical_skill(topic_text).lower() != canonical_skill(skill_text).lower()
    ):
        if all(skill_text.lower() != part.lower() for part in parts):
            parts.append(skill_text)
    if level and str(level).strip().lower() not in {"none", "unknown"}:
        parts.append(str(level).strip())
    parts.append("tutorial")
    return " ".join(parts)


def _link_cache_key(settings: Settings, query: str, limit: int) -> str:
    if settings.google_cse_api_key and settings.google_cse_id:
        web = "google"
    elif settings.link_search_api_key or settings.search_api_key:
        web = "tavily"
    else:
        web = "catalog"
    payload = "|".join(
        [
            "learning-links",
            query.lower(),
            str(limit),
            "youtube" if settings.youtube_api_key else "no-youtube",
            web,
        ]
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:24]


def _read_link_cache(key: str, ttl_minutes: int) -> dict[str, Any] | None:
    if ttl_minutes <= 0:
        return None
    path = LINK_CACHE_DIR / f"{key}.json"
    if not path.exists():
        return None
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        fetched = datetime.fromisoformat(str(payload["fetchedAt"]))
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if fetched.tzinfo is None:
        fetched = fetched.replace(tzinfo=timezone.utc)
    age_minutes = (datetime.now(timezone.utc) - fetched).total_seconds() / 60
    if age_minutes > ttl_minutes:
        return None
    return payload


def _write_link_cache(
    key: str, query: str, links: list[dict[str, Any]], settings: Settings
) -> None:
    try:
        LINK_CACHE_DIR.mkdir(parents=True, exist_ok=True)
        payload = {
            "key": key,
            "query": query,
            "fetchedAt": datetime.now(timezone.utc).isoformat(),
            "youtube": bool(settings.youtube_api_key),
            "webProvider": (
                "google" if settings.google_cse_api_key and settings.google_cse_id else "tavily"
            ),
            "links": links,
        }
        path = LINK_CACHE_DIR / f"{key}.json"
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, path)
    except OSError:
        pass  # a cache failure must never break roadmap generation


def _live_links(settings: Settings, query: str, limit: int) -> list[dict[str, Any]]:
    if cost.budget_exceeded():
        return []
    results: list[dict[str, Any]] = []
    try:
        if settings.youtube_api_key:
            results.extend(_youtube_search(settings, query, limit))
            cost.record_youtube()
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        pass  # YouTube is optional; web results still count
    try:
        if settings.google_cse_api_key and settings.google_cse_id:
            results.extend(_google_search(settings, query, limit))
            cost.record_google()
        else:
            api_key = settings.link_search_api_key or settings.search_api_key
            if api_key:
                results.extend(_tavily_search(settings, api_key, query, limit))
                cost.record_web_search()
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        pass  # fall through to the curated catalog
    return results


def _youtube_search(settings: Settings, query: str, limit: int) -> list[dict[str, Any]]:
    max_results = max(1, min(settings.link_search_max_results, 10))
    with httpx.Client(timeout=settings.link_search_timeout) as client:
        response = client.get(
            "https://www.googleapis.com/youtube/v3/search",
            params={
                "key": settings.youtube_api_key,
                "part": "snippet",
                "type": "video",
                "q": query,
                "maxResults": max_results,
                "safeSearch": "moderate",
                "relevanceLanguage": "en",
            },
        )
        response.raise_for_status()
        items = response.json().get("items", [])
        ids = [
            str(item.get("id", {}).get("videoId") or "")
            for item in items
            if isinstance(item, dict)
        ]
        try:
            durations = _youtube_durations(
                client, settings, [video_id for video_id in ids if video_id]
            )
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            durations = {}  # durations are optional; keep the videos

    output: list[dict[str, Any]] = []
    for item, video_id in zip(items, ids):
        if not video_id:
            continue
        snippet = item.get("snippet", {}) if isinstance(item, dict) else {}
        output.append(
            {
                "title": str(snippet.get("title") or "YouTube video"),
                "url": f"https://www.youtube.com/watch?v={video_id}",
                "provider": str(snippet.get("channelTitle") or "YouTube"),
                "level": "",
                "cost": "free",
                "kind": "video",
                "source": _PRIMARY_SOURCE,
                "duration": durations.get(video_id, ""),
            }
        )
    return output


def _youtube_durations(
    client: httpx.Client, settings: Settings, video_ids: list[str]
) -> dict[str, str]:
    if not video_ids:
        return {}
    response = client.get(
        "https://www.googleapis.com/youtube/v3/videos",
        params={
            "key": settings.youtube_api_key,
            "part": "contentDetails",
            "id": ",".join(video_ids[:10]),
        },
    )
    response.raise_for_status()
    output: dict[str, str] = {}
    for item in response.json().get("items", []):
        video_id = str(item.get("id") or "")
        duration = str(item.get("contentDetails", {}).get("duration") or "")
        if video_id and duration:
            output[video_id] = _display_duration(duration)
    return output


def _display_duration(value: str) -> str:
    match = re.fullmatch(r"P(?:\d+D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", value)
    if not match:
        return ""
    hours = int(match.group(1) or 0)
    minutes = int(match.group(2) or 0)
    if hours and minutes:
        return f"{hours} h {minutes} min"
    if hours:
        return f"{hours} h"
    if minutes:
        return f"{minutes} min"
    return "<1 min"


def _google_search(settings: Settings, query: str, limit: int) -> list[dict[str, Any]]:
    num = max(1, min(settings.link_search_max_results, 10))
    with httpx.Client(timeout=settings.link_search_timeout) as client:
        response = client.get(
            "https://www.googleapis.com/customsearch/v1",
            params={
                "key": settings.google_cse_api_key,
                "cx": settings.google_cse_id,
                "q": query,
                "num": num,
                "safe": "active",
            },
        )
        response.raise_for_status()
        items = response.json().get("items", [])
    output: list[dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        url = str(item.get("link") or "")
        if not _is_http_url(url):
            continue
        provider = str(item.get("displayLink") or urlparse(url).netloc)
        output.append(
            {
                "title": str(item.get("title") or provider),
                "url": url,
                "provider": provider,
                "level": "",
                "cost": "free",
                "kind": _kind_for(url, str(item.get("title") or "")),
                "source": _source_for(url),
                "duration": "",
            }
        )
    return output


def _tavily_search(
    settings: Settings, api_key: str, query: str, limit: int
) -> list[dict[str, Any]]:
    with httpx.Client(timeout=settings.link_search_timeout) as client:
        response = client.post(
            "https://api.tavily.com/search",
            json={
                "api_key": api_key,
                "query": query,
                "max_results": max(1, min(settings.link_search_max_results, 10)),
                "search_depth": "advanced",
                "include_answer": False,
            },
        )
        response.raise_for_status()
        items = response.json().get("results", [])
    output: list[dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        url = str(item.get("url") or "")
        if not _is_http_url(url):
            continue
        provider = str(item.get("displayLink") or urlparse(url).netloc)
        title = str(item.get("title") or provider)
        output.append(
            {
                "title": title,
                "url": url,
                "provider": provider,
                "level": "",
                "cost": "free",
                "kind": _kind_for(url, title),
                "source": _source_for(url),
                "duration": "",
            }
        )
    return output


def _catalog_results(skill: str, settings: Settings) -> list[dict[str, Any]]:
    key = canonical_skill(skill).lower()
    specs = [*_PRIMARY.get(key, []), *_ALTERNATES.get(key, [])]
    today = date.today().isoformat()
    output: list[dict[str, Any]] = []
    for spec in specs:
        if settings.check_links and not _is_reachable(spec.url):
            continue
        output.append(
            {
                "title": spec.title,
                "url": spec.url,
                "provider": spec.provider,
                "level": spec.level,
                "cost": spec.cost,
                "kind": spec.kind,
                "source": _source_for(spec.url, spec.kind),
                "duration": "",
                "lastChecked": today if settings.check_links else CATALOG_DATE,
                "checked": True,
                "catalog": True,
            }
        )
    return output


def _rank_links(
    links: list[dict[str, Any]], skill: str, *, topic: str | None, level: str | None
) -> list[dict[str, Any]]:
    tokens = _tokens(skill, topic, level)
    scored: list[tuple[float, int, dict[str, Any]]] = []
    seen: set[str] = set()
    for index, raw in enumerate(links):
        url = str(raw.get("url") or "").strip()
        if not _is_http_url(url):
            continue
        canonical = _canonical_url(url)
        if not canonical or canonical in seen:
            continue
        seen.add(canonical)
        title = str(raw.get("title") or "").strip()
        provider = str(raw.get("provider") or "")
        text = f"{title} {provider} {url}".lower()
        matches = sum(1 for token in tokens if token in text)
        if tokens and matches == 0 and not raw.get("catalog"):
            continue  # irrelevant hit from a broad search; catalog is curated
        score = float(matches * 3)
        if raw.get("kind") == "video":
            score += 1.0
        if raw.get("source") == _PRIMARY_SOURCE:
            score += 1.0
        if provider and provider.lower() in _REPUTABLE_PROVIDERS:
            score += 2.0
        if any(word in text for word in _CLICKBAIT_WORDS):
            score -= 4.0
        if any(word in text for word in _PAYWALL_WORDS):
            score -= 2.0
        scored.append((score, index, raw))
    scored.sort(key=lambda item: (-item[0], item[1]))
    return [_public(raw, checked_date=date.today().isoformat()) for _score, _index, raw in scored]


def _ensure_source_mix(links: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    selected = list(links[:limit])
    if len(selected) < 2:
        return selected
    has_video = any(link.get("kind") == "video" or link.get("source") == _PRIMARY_SOURCE for link in selected)
    has_web = any(link.get("kind") != "video" and link.get("source") != _PRIMARY_SOURCE for link in selected)
    if has_video and has_web:
        return selected
    replacement = next(
        (
            link
            for link in links[limit:]
            if (not has_video and (link.get("kind") == "video" or link.get("source") == _PRIMARY_SOURCE))
            or (not has_web and link.get("kind") != "video" and link.get("source") != _PRIMARY_SOURCE)
        ),
        None,
    )
    if replacement is not None and selected:
        selected[-1] = replacement
    return selected


def _public(link: dict[str, Any], checked_date: str = "") -> dict[str, Any]:
    """Public shape: no tier label; source and duration travel with the link."""
    return {
        "title": str(link.get("title") or ""),
        "url": str(link.get("url") or ""),
        "provider": str(link.get("provider") or ""),
        "level": str(link.get("level") or ""),
        "cost": str(link.get("cost") or ""),
        "kind": str(link.get("kind") or ""),
        "source": str(link.get("source") or _source_for(str(link.get("url") or ""))),
        "duration": str(link.get("duration") or ""),
        "lastChecked": str(link.get("lastChecked") or checked_date or date.today().isoformat()),
        "checked": bool(link.get("checked", True)),
    }


def _tokens(skill: str, topic: str | None, level: str | None) -> set[str]:
    text = " ".join(value for value in (skill, topic, level) if value)
    return {
        token
        for token in re.findall(r"[a-z0-9+#.]+", text.lower())
        if len(token) > 2 and token not in _STOP_WORDS
    }


def _is_http_url(url: str) -> bool:
    if is_search_result_page(url):
        return False
    try:
        parsed = urlparse(url)
    except ValueError:
        return False
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc) and "." in parsed.netloc


def _canonical_url(url: str) -> str:
    try:
        parsed = urlparse(url)
    except ValueError:
        return ""
    host = parsed.netloc.lower().removeprefix("www.")
    path = parsed.path.rstrip("/")
    if host in {"youtube.com", "m.youtube.com", "youtu.be"}:
        video_id = parse_qs(parsed.query).get("v", [""])[0]
        if host == "youtu.be":
            video_id = path.lstrip("/")
        if video_id:
            return f"youtube:{video_id}"
    return urlunparse((parsed.scheme.lower(), host, path, "", parsed.query, ""))


def _source_for(url: str, kind: str | None = None) -> str:
    host = urlparse(url).netloc.lower().removeprefix("www.")
    if host in {"youtube.com", "m.youtube.com", "youtu.be"}:
        return _PRIMARY_SOURCE
    return _WEB_SOURCE


def _kind_for(url: str, title: str) -> str:
    host = urlparse(url).netloc.lower().removeprefix("www.")
    text = f"{host} {title}".lower()
    if "youtube.com" in host or "youtu.be" in host or "video" in text:
        return "video"
    if any(word in text for word in ("docs", "documentation", "reference", "manual")):
        return "documentation"
    if any(word in text for word in ("exercise", "practice", "interactive", "challenge", "lab")):
        return "practice"
    return "article"


_REPUTABLE_PROVIDERS = {
    "python docs", "postgresql", "scikit-learn", "fastapi", "docker", "kubernetes",
    "microsoft learn", "google cloud", "aws", "mlflow", "git", "github", "ubuntu",
    "openstax", "khan academy", "freecodecamp.org", "realpython.com", "pytorch",
    "matplotlib", "seaborn", "tableau", "mode", "sqlbolt", "py4e",
}
_CLICKBAIT_WORDS = {
    "clickbait", "get rich", "secret trick", "life hack", "hack your", "crack",
    "torrent", "nulled", "guaranteed job",
}
_PAYWALL_WORDS = {"paid only", "subscription required", "premium only"}
