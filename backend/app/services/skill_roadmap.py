"""On-demand roadmap for exactly one selected skill gap.

The Career Coach (LLM) chooses the teaching sequence and supplies hour
estimates. Python supplies every fact it must respect (priority, demand,
levels, coverage), validates the draft, labels the estimates, sums the total
and only writes to the database when the user explicitly saves.
"""

from __future__ import annotations

import json
import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.agents.prompts import CAREER_COACH
from app.agents.schemas import (
    SkillRoadmapLinkCandidate,
    SkillRoadmapOutput,
    SkillRoadmapPhaseOutput,
    SkillRoadmapTaskOutput,
)
from app.core.config import get_settings
from app.db.base import SessionLocal
from app.db.models import AnalysisRun, JobListing, LearningLink, Roadmap, RoadmapTask, User
from app.schemas.roadmaps import SkillRoadmapDraft, SkillRoadmapSave
from app.services.links import find_learning_links, suggested_search
from app.services.roadmap import NOT_STARTED, recalculate
from app.services.roadmap_validation import RESOURCE_MISSING, validate_roadmap
from app.services.skills import canonical_skill, level_index, skill_key

LLM_SOURCE = "llm_estimate"
TEMPLATE_SOURCE = "template_estimate"


def llm_available() -> bool:
    """Check optional LLM availability without importing LangChain offline."""
    if get_settings().llm_provider.strip().lower() in {"", "none", "off", "disabled"}:
        return False
    from app.agents.llm import llm_available as check_llm_available

    return check_llm_available()


def run_structured_agent(**kwargs: Any) -> Any:
    """Load the LangChain runner only when a configured roadmap needs it."""
    from app.agents.llm import run_structured_agent as run_agent

    return run_agent(**kwargs)


class RoadmapScopeError(ValueError):
    """The selected skill is not an actionable gap for this job."""


class RoadmapConflict(RuntimeError):
    """A saved roadmap already exists; the user must confirm replacement."""

    def __init__(self, roadmap_id: str) -> None:
        super().__init__("A saved roadmap already exists for this skill.")
        self.roadmap_id = roadmap_id


def _job_and_user(job_id: str) -> tuple[JobListing, User] | None:
    with SessionLocal() as db:
        job = db.get(JobListing, job_id)
        run = db.get(AnalysisRun, job.run_id) if job and job.run_id else None
        user = db.get(User, run.user_id) if run and run.user_id else None
        if job is None or user is None:
            return None
        return job, user


def _gap_for_skill(job_id: str, skill_name: str) -> tuple[dict[str, Any], dict[str, Any]] | None:
    from app.services import assessment  # local import avoids a cycle

    analysis = assessment.compute_gaps(job_id)
    if analysis is None:
        return None
    wanted = skill_key(skill_name)
    for gap in analysis["gaps"]:
        if skill_key(gap["skill"]) == wanted:
            return gap, analysis
    return None


def _learning_links(
    skill: str, level: str | None = None, topic: str | None = None, limit: int = 5
) -> list[dict[str, Any]]:
    return find_learning_links(skill, level=level, topic=topic, limit=limit)


def _link_payload(link: dict[str, Any]) -> dict[str, Any]:
    return {
        "title": str(link.get("title") or ""),
        "url": str(link.get("url") or ""),
        "provider": str(link.get("provider") or ""),
        "level": str(link.get("level") or ""),
        "cost": str(link.get("cost") or ""),
        "kind": str(link.get("kind") or ""),
        "source": str(link.get("source") or ""),
        "duration": str(link.get("duration") or ""),
        "last_checked": str(link.get("lastChecked") or link.get("last_checked") or ""),
        "checked": bool(link.get("checked", True)),
    }


def _percentages_ok(text: str, gap: dict[str, Any]) -> bool:
    """Reject invented demand percentages such as '95% of postings'."""
    allowed: set[int] = set()
    if gap.get("demand_pct") is not None:
        allowed.add(round(float(gap["demand_pct"])))
    for raw in re.findall(r"(\d+(?:\.\d+)?)\s*%\s*(?:of|demand|postings|listings)", text.lower()):
        if round(float(raw)) not in allowed:
            return False
    for raw in re.findall(r"(\d[\d,]*)\s+(?:postings|listings)", text.lower()):
        count = int(raw.replace(",", ""))
        citation = str(gap.get("demand_citation") or "")
        citation_numbers = {int(value.replace(",", "")) for value in re.findall(r"\d[\d,]*", citation)}
        if count not in citation_numbers:
            return False
    return True


def _validate_output(output: SkillRoadmapOutput, gap: dict[str, Any]) -> list[str]:
    issues: list[str] = []
    if skill_key(output.skill) != skill_key(gap["skill"]):
        issues.append("The roadmap must target exactly the selected skill.")
    if not 3 <= len(output.phases) <= 4:
        issues.append("A skill roadmap needs 3-4 phases.")
    if not _percentages_ok(output.overview, gap):
        issues.append("Overview contains an unsupported demand percentage.")

    for phase in output.phases:
        if not phase.title.strip():
            issues.append("Every phase needs a title.")
        if not phase.objective.strip() or not phase.project.strip() or not phase.milestone.strip():
            issues.append(f"Phase '{phase.title}' needs an objective, project and milestone.")
        if phase.est_hours <= 0:
            issues.append(f"Phase '{phase.title}' needs a positive hour estimate.")
        if not 1 <= len(phase.tasks) <= 6:
            issues.append(f"Phase '{phase.title}' needs 1-6 tasks.")
        for task in phase.tasks:
            if not task.title.strip() or not task.topic.strip():
                issues.append("Every task needs a title and topic.")
            if not task.exercise.strip() or not task.milestone.strip():
                issues.append(f"Task '{task.title}' needs an exercise and milestone.")
            if not task.advice.strip():
                issues.append(f"Task '{task.title}' needs advice.")
            if task.est_hours <= 0:
                issues.append(f"Task '{task.title}' needs a positive hour estimate.")
            if not _percentages_ok(task.advice, gap):
                issues.append(f"Task '{task.title}' contains an unsupported demand percentage.")
    return issues


def _template_topics(skill: str) -> list[str]:
    key = skill_key(skill)
    hints: dict[str, list[str]] = {
        "sql": [
            "SELECT, filtering and sorting",
            "Joins across related tables",
            "GROUP BY, aggregates and subqueries",
            "Window functions and analytical queries",
            "Query planning and readable SQL",
            "A small reporting dataset",
            "A query portfolio with documented answers",
            "Publish the portfolio and link it from your CV",
        ],
        "python": [
            "Syntax, types and control flow",
            "Functions, modules and packages",
            "Files, errors and virtual environments",
            "Working with a small dataset",
        ],
        "fastapi": [
            "HTTP basics and request/response",
            "Routes and Pydantic validation",
            "A prediction endpoint",
            "Tests, docs and a small deployment",
        ],
        "docker": [
            "Images, containers and Dockerfiles",
            "Volumes, ports and environment variables",
            "Containerise one small app",
            "Compose and publish a reproducible image",
        ],
        "power bi": [
            "Data import and the data model",
            "Measures and basic DAX",
            "Charts, filters and slicers",
            "Publish a dashboard and explain the insights",
        ],
        "figma": [
            "Frames, components and styles",
            "Wireframes and user flows",
            "A small interactive prototype",
            "Usability notes and a published case study",
        ],
        "seo": [
            "Search intent and keyword research",
            "On-page structure and metadata",
            "Content briefs and internal links",
            "Measure results and document the lift",
        ],
    }
    base = hints.get(
        key,
        [
            f"{skill} fundamentals",
            f"{skill} terminology and tools",
            f"Guided {skill} practice",
            f"A small {skill} deliverable",
            f"Reviewing {skill} work",
            f"A portfolio-sized {skill} project",
            f"Documenting the {skill} project",
            f"Publishing proof of {skill}",
        ],
    )
    while len(base) < 8:
        base.append(f"{skill} practice {len(base) + 1}")
    return base[:8]


def _template_output(gap: dict[str, Any], allowed_links: list[dict[str, Any]]) -> SkillRoadmapOutput:
    skill = str(gap["skill"])
    topics = _template_topics(skill)
    span = max(level_index(gap.get("target_level")) - level_index(gap.get("current_level")), 1)
    base = {1: 4.0, 2: 7.0}.get(span, 10.0)
    phase_hours = [base, base + 2.0, base + 3.0, max(2.0, base - 2.0)]
    citation = str(gap.get("demand_citation") or "this posting")
    coverage = gap.get("coverage")
    coverage_note = {
        "Covered": "Coursework covered the topic, but your level is not evidenced yet.",
        "Scheduled for a later year": "Your curriculum schedules this later, so keep the scope light.",
        "Unclear": "The course title is broad, so treat this as self-study until the outline is checked.",
    }.get(str(coverage), "Nothing in your confirmed profile or curriculum covers it yet.")
    prove = gap.get("gap_type") == "prove"

    phase_titles = (
        [
            "Phase 1 · Audit what you already have",
            "Phase 2 · Refresh the weak areas",
            "Phase 3 · Build a proof project",
            "Phase 4 · Publish and link it",
        ]
        if prove
        else [
            "Phase 1 · Foundations",
            "Phase 2 · Guided practice",
            "Phase 3 · Portfolio project",
            "Phase 4 · Proof and publish",
        ]
    )
    phase_objectives = [
        f"Understand the core ideas behind {skill}.",
        f"Use {skill} on guided exercises without looking everything up.",
        f"Apply {skill} in one small end-to-end deliverable.",
        f"Turn the work into visible evidence for the target role.",
    ]
    phase_projects = [
        f"A notes page with five worked {skill} examples.",
        f"A practice set you can explain out loud.",
        f"A small {skill} portfolio project for {gap.get('job_title', 'the target role')}.",
        "A README and a CV bullet linked to the published work.",
    ]
    phase_milestones = [
        f"You can explain the five core {skill} ideas in your own words.",
        "You complete the exercises without copying a full solution.",
        "The project runs end to end and has a short README.",
        "The artifact is public and linked from your CV.",
    ]

    task_counts = [2, 2, 2, 1]
    phases: list[SkillRoadmapPhaseOutput] = []
    topic_index = 0
    link_index = 0
    for index in range(4):
        tasks: list[SkillRoadmapTaskOutput] = []
        count = task_counts[index]
        per_task = round(phase_hours[index] / count, 1)
        for _ in range(count):
            topic = topics[topic_index % len(topics)]
            topic_index += 1
            links: list[SkillRoadmapLinkCandidate] = []
            if allowed_links:
                ordered = allowed_links[link_index:] + allowed_links[:link_index]
                link_index += 1
                for link in ordered[:5]:
                    links.append(
                        SkillRoadmapLinkCandidate(
                            title=str(link.get("title") or ""),
                            url=str(link.get("url") or ""),
                        )
                    )
            tasks.append(
                SkillRoadmapTaskOutput(
                    title=topic,
                    topic=topic,
                    exercise=f"Do one small exercise that uses {topic} and write down what surprised you.",
                    milestone=f"A saved example of {topic} that you can explain in two minutes.",
                    advice=(
                        f"{skill} appears in {citation}. This task moves you from "
                        f"{gap.get('current_level') or 'None'} toward {gap.get('target_level')}. "
                        f"{coverage_note} The hours shown are planning estimates."
                    ),
                    est_hours=per_task,
                    links=links,
                )
            )
        phases.append(
            SkillRoadmapPhaseOutput(
                title=phase_titles[index],
                objective=phase_objectives[index],
                project=phase_projects[index],
                milestone=phase_milestones[index],
                est_hours=phase_hours[index],
                tasks=tasks,
            )
        )
    return SkillRoadmapOutput(
        skill=skill,
        overview=(
            f"A focused roadmap for {skill}, starting from {gap.get('current_level') or 'None'} "
            f"toward {gap.get('target_level')}. Priority and demand come from Python; hours are estimates."
        ),
        phases=phases,
    )


def _draft_from_output(
    output: SkillRoadmapOutput,
    *,
    gap: dict[str, Any],
    job: JobListing,
    analysis: dict[str, Any],
    allowed_links: list[dict[str, Any]],
    source: str,
    model: str | None,
    existing_roadmap_id: str | None,
    hours_per_week: float | None = None,
    target_date: str | None = None,
) -> dict[str, Any]:
    allowed_by_url = {str(link.get("url")): link for link in allowed_links}
    current_key = skill_key(gap["skill"])
    other_gaps = {
        skill_key(item["skill"]): item
        for item in analysis.get("gaps", [])
        if skill_key(item["skill"]) != current_key and item.get("gap_id")
    }
    phases: list[dict[str, Any]] = []
    total = 0.0
    for phase in output.phases:
        tasks: list[dict[str, Any]] = []
        for task in phase.tasks:
            links: list[dict[str, Any]] = []
            seen_urls: set[str] = set()
            for candidate in task.links:
                link = allowed_by_url.get(candidate.url)
                if link is None:
                    continue  # never accept a URL the search did not provide
                url = str(link.get("url") or "")
                if not url or url in seen_urls:
                    continue
                seen_urls.add(url)
                links.append(_link_payload(link))
                if len(links) == 5:
                    break
            if len(links) < 5:
                # Prefer results for this node's topic, then the skill's top
                # results. Show fewer when fewer relevant links exist rather
                # than forcing a poor link.
                topic_links = _learning_links(
                    gap["skill"],
                    level=gap.get("target_level"),
                    topic=task.topic or task.title,
                    limit=5,
                )
                for link in [*topic_links, *allowed_links]:
                    url = str(link.get("url") or "")
                    if not url or url in seen_urls:
                        continue
                    seen_urls.add(url)
                    links.append(_link_payload(link))
                    if len(links) == 5:
                        break
            hours = round(float(task.est_hours), 1)
            total += hours
            linked = other_gaps.get(skill_key(task.title)) or other_gaps.get(
                skill_key(task.topic)
            )
            tasks.append(
                {
                    "title": task.title[:200],
                    "gap_id": str(gap.get("gap_id") or ""),
                    "prerequisite_gap_id": str(linked.get("gap_id") or "") if linked else "",
                    "topic": task.topic,
                    "exercise": task.exercise,
                    "milestone": task.milestone,
                    "advice": task.advice,
                    "est_hours": hours,
                    "est_duration": f"{hours:g} hours estimated",
                    "estimate_source": (
                        LLM_SOURCE if source == "llm" else TEMPLATE_SOURCE
                    ),
                    "links": links,
                    "resource_note": "" if links else RESOURCE_MISSING,
                    "suggested_search": "" if links else suggested_search(task.title),
                }
            )
        phase_hours = round(sum(task["est_hours"] for task in tasks), 1) or round(
            float(phase.est_hours), 1
        )
        phases.append(
            {
                "title": phase.title[:120],
                "objective": phase.objective,
                "project": phase.project,
                "milestone": phase.milestone,
                "est_hours": phase_hours,
                "tasks": tasks,
            }
        )
    total = round(total, 1)
    totals = recalculate(
        [
            {
                "status": NOT_STARTED,
                "estHours": task["est_hours"],
                "phase": phase["title"],
            }
            for phase in phases
            for task in phase["tasks"]
        ],
        hours_per_week,
        target_date,
    )
    return {
        "skill": canonical_skill(gap["skill"]),
        "gap_id": str(gap.get("gap_id") or ""),
        "job_id": job.id,
        "job_title": job.title,
        "company": job.company,
        "current_level": gap.get("current_level") or "None",
        "target_level": gap.get("target_level") or "Beginner",
        "priority": gap.get("priority") or "Medium",
        "demand_pct": gap.get("demand_pct"),
        "demand_citation": gap.get("demand_citation") or "",
        "coverage": gap.get("coverage"),
        "gap_type": gap.get("gap_type") or "learn",
        "overview": output.overview,
        "phases": phases,
        "total_hours": total,
        "fit_note": totals["fitNote"],
        "estimate_source": LLM_SOURCE if source == "llm" else TEMPLATE_SOURCE,
        "model": model,
        "source": source,
        "saved": False,
        "existing_roadmap_id": existing_roadmap_id,
    }


def _llm_output(
    *,
    gap: dict[str, Any],
    job: JobListing,
    allowed_links: list[dict[str, Any]],
    hours_per_week: float | None,
    target_date: str | None,
) -> tuple[SkillRoadmapOutput | None, list[str]]:
    """Run the Coach with one validator retry; return output and its warnings."""
    if not llm_available():
        return None, []
    prompt = json.dumps(
        {
            "selectedSkill": {
                "skill": gap["skill"],
                "currentLevel": gap.get("current_level"),
                "targetLevel": gap.get("target_level"),
                "priority": gap.get("priority"),
                "demandPct": gap.get("demand_pct"),
                "demandCitation": gap.get("demand_citation"),
                "coverage": gap.get("coverage"),
                "gapType": gap.get("gap_type"),
            },
            "job": {"title": job.title, "company": job.company, "location": job.location},
            "hoursPerWeek": hours_per_week,
            "targetDate": target_date,
            "allowedLinks": [
                {"title": link.get("title"), "url": link.get("url"), "provider": link.get("provider")}
                for link in allowed_links
            ],
            "rules": [
                "Exactly one skill: the selectedSkill above.",
                "3-4 phases: foundations, guided practice, portfolio project, proof.",
                "Every phase needs objective, project, milestone, tasks and estimated hours.",
                "Every task needs title, topic, exercise, milestone, advice and estimated hours.",
                "Copy priority and demand facts exactly; do not invent job titles, statistics or URLs.",
                "Use only allowedLinks URLs, up to five per task; leave links empty when none fit.",
                "Do not rank or label links; Python already filtered them for relevance.",
            ],
        },
        default=str,
    )[:12000]
    issues: list[str] = []
    for attempt in range(2):  # one retry, then the deterministic fallback
        output = run_structured_agent(
            schema=SkillRoadmapOutput,
            system_prompt=CAREER_COACH,
            user_prompt=prompt,
        )
        if output is None:
            issues.append(f"Coach attempt {attempt + 1} returned no usable roadmap.")
            continue
        problems = _validate_output(output, gap)
        if not problems:
            return output, issues
        issues.extend(problems)
    return None, issues


def _existing_roadmap_id(
    db: Session, user_id: str, job_id: str, skill: str
) -> str | None:
    rows = db.scalars(
        select(Roadmap)
        .where(
            Roadmap.user_id == user_id,
            Roadmap.job_id == job_id,
            Roadmap.saved.is_(True),
        )
        .order_by(Roadmap.version.desc())
    ).all()
    wanted = skill_key(skill)
    for row in rows:
        if row.skill_name and skill_key(row.skill_name) == wanted:
            return row.id
    return None


def generate_draft(
    job_id: str,
    skill_name: str,
    hours_per_week: float | None = None,
    target_date: str | None = None,
) -> dict[str, Any] | None:
    """Generate a draft without writing the database."""
    found = _gap_for_skill(job_id, skill_name)
    if found is None:
        return None
    gap, analysis = found
    if gap.get("gap_type") == "scheduled":
        raise RoadmapScopeError("This skill is scheduled later in your curriculum, so no roadmap is offered yet.")

    context = _job_and_user(job_id)
    if context is None:
        return None
    job, user = context

    allowed_links = _learning_links(
        gap["skill"], level=gap.get("target_level"), limit=5
    )
    output, llm_issues = _llm_output(
        gap=gap,
        job=job,
        allowed_links=allowed_links,
        hours_per_week=hours_per_week,
        target_date=target_date,
    )
    source = "llm" if output is not None else "template"
    model = get_settings().llm_model if source == "llm" else None
    if output is None:
        output = _template_output(gap, allowed_links)

    with SessionLocal() as db:
        existing = _existing_roadmap_id(db, user.id, job.id, gap["skill"])

    allowed_urls = {str(link.get("url") or "") for link in allowed_links}

    def build(candidate: SkillRoadmapOutput, candidate_source: str) -> dict[str, Any]:
        return _draft_from_output(
            candidate,
            gap=gap,
            job=job,
            analysis=analysis,
            allowed_links=allowed_links,
            source=candidate_source,
            model=model if candidate_source == "llm" else None,
            existing_roadmap_id=existing,
            hours_per_week=hours_per_week,
            target_date=target_date,
        )

    draft = build(output, source)
    report = validate_roadmap(
        draft,
        gap=gap,
        job_title=job.title,
        company=job.company,
        allowed_urls=allowed_urls,
    )
    if report["blocking"] and source == "llm":
        # The LLM could not pass after one retry: deterministic template.
        llm_issues = [
            *llm_issues,
            "Coach output failed validation; the deterministic template was used.",
            *report["blocking"],
        ]
        source = "template"
        output = _template_output(gap, allowed_links)
        draft = build(output, source)
        report = validate_roadmap(
            draft,
            gap=gap,
            job_title=job.title,
            company=job.company,
            allowed_urls=allowed_urls,
        )

    if source == "template" and llm_issues:
        llm_issues.append(
            "Coach output failed validation; the deterministic template was used."
        )
    draft["confidence"] = report["confidence"]
    draft["warnings"] = list(dict.fromkeys([*llm_issues, *report["warnings"]]))
    return draft


def get_saved(job_id: str, skill_name: str) -> dict[str, Any] | None:
    context = _job_and_user(job_id)
    if context is None:
        return None
    job, user = context
    with SessionLocal() as db:
        roadmap_id = _existing_roadmap_id(db, user.id, job.id, skill_name)
    if roadmap_id is None:
        return None
    from app.services import assessment

    return assessment.get_roadmap(roadmap_id)


def _task_rows(draft: SkillRoadmapDraft, allowed_urls: set[str]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    order = 0
    for phase_index, phase in enumerate(draft.phases, start=1):
        for task_index, task in enumerate(phase.tasks):
            order += 1
            links = [
                link.model_dump()
                for link in task.links
                if link.url in allowed_urls
            ][:5]
            rows.append(
                {
                    "phase": phase.title,
                    "order_index": order,
                    "title": task.title,
                    "gap_id": task.gap_id or None,
                    "prerequisite_gap_id": task.prerequisite_gap_id or None,
                    "topic": task.topic,
                    "exercise": task.exercise,
                    "milestone": task.milestone,
                    "advice": task.advice,
                    "est_hours": round(float(task.est_hours), 1),
                    "est_duration": f"{float(task.est_hours):g} hours estimated",
                    "estimate_source": task.estimate_source
                    or draft.estimate_source,
                    "task_type": "prerequisite_topic" if phase_index == 1 else "target_skill",
                    "is_prerequisite": phase_index == 1,
                    "links": links,
                    "resource_note": "" if links else RESOURCE_MISSING,
                    "suggested_search": "" if links else suggested_search(task.title),
                }
            )
    return rows


def save_draft(job_id: str, payload: SkillRoadmapSave) -> dict[str, Any] | None:
    """Persist the user-approved draft; replace only when explicitly confirmed."""
    context = _job_and_user(job_id)
    if context is None:
        return None
    job, user = context
    found = _gap_for_skill(job_id, payload.skill_name)
    if found is None:
        return None
    gap, analysis = found
    if gap.get("gap_type") == "scheduled":
        raise RoadmapScopeError(
            "This skill is scheduled later in your curriculum, so no roadmap is offered yet."
        )
    draft = payload.draft
    if skill_key(draft.skill) != skill_key(gap["skill"]) or skill_key(payload.skill_name) != skill_key(gap["skill"]):
        raise RoadmapScopeError("The saved roadmap must target exactly the selected skill.")
    if not 3 <= len(draft.phases) <= 4:
        raise RoadmapScopeError("A skill roadmap must have 3-4 phases.")
    if any(
        phase.est_hours <= 0 or not phase.tasks
        or any(task.est_hours <= 0 for task in phase.tasks)
        for phase in draft.phases
    ):
        raise RoadmapScopeError("Every phase and task needs a positive hour estimate.")

    allowed_urls = {
        str(link.get("url"))
        for link in _learning_links(gap["skill"], level=gap.get("target_level"), limit=5)
    }
    # Topic queries were cached during generation; add them only when a task
    # carries a URL outside the skill-level set, so saving stays cheap.
    for phase in draft.phases:
        for task in phase.tasks:
            task_urls = {str(link.url) for link in task.links}
            if task_urls and not task_urls <= allowed_urls:
                allowed_urls.update(
                    str(link.get("url"))
                    for link in _learning_links(
                        gap["skill"],
                        level=gap.get("target_level"),
                        topic=task.topic or task.title,
                        limit=5,
                    )
                )
    report = validate_roadmap(
        draft.model_dump(),
        gap=gap,
        job_title=job.title,
        company=job.company,
        allowed_urls=allowed_urls,
    )
    if report["blocking"]:
        raise RoadmapScopeError(
            "The draft failed roadmap validation: " + " ".join(report["blocking"][:3])
        )

    tasks = _task_rows(draft, allowed_urls)
    estimate_source = (
        draft.estimate_source
        if draft.estimate_source in {LLM_SOURCE, TEMPLATE_SOURCE}
        else TEMPLATE_SOURCE
    )
    valid_gap_ids = {str(item.get("gap_id")) for item in analysis.get("gaps", []) if item.get("gap_id")}
    for task in tasks:
        # The draft is one skill: every task belongs to the selected gap. A
        # prerequisite link is only kept if it points at a real selected gap.
        task["gap_id"] = gap.get("gap_id")
        task["estimate_source"] = estimate_source
        if task["prerequisite_gap_id"] not in valid_gap_ids:
            task["prerequisite_gap_id"] = None
    total_hours = round(sum(task["est_hours"] for task in tasks), 1)
    totals = recalculate(
        [{"status": NOT_STARTED, "estHours": task["est_hours"], "phase": task["phase"]} for task in tasks],
        payload.hours_per_week,
        payload.target_date,
    )

    with SessionLocal() as db:
        existing_id = _existing_roadmap_id(db, user.id, job.id, gap["skill"])
        if existing_id and not payload.replace:
            raise RoadmapConflict(existing_id)
        latest = db.scalars(
            select(Roadmap)
            .where(Roadmap.user_id == user.id, Roadmap.job_id == job.id)
            .order_by(Roadmap.version.desc())
        ).first()
        version = (latest.version + 1) if latest else 1
        previous_summary = ""
        if existing_id:
            old = db.get(Roadmap, existing_id)
            if old is not None:
                # Keep earlier versions as history; only one row stays saved.
                old.saved = False
                previous_summary = old.summary
                db.flush()

        change_note = totals["fitNote"]
        if previous_summary:
            change_note = (
                f"{change_note} Replaces the previous saved version: {previous_summary}"
            ).strip()

        roadmap = Roadmap(
            user_id=user.id,
            job_id=job.id,
            skill_name=canonical_skill(gap["skill"]),
            gap_id=gap.get("gap_id"),
            version=version,
            summary=(
                f"{canonical_skill(gap['skill'])} roadmap · {len(tasks)} tasks · "
                f"{total_hours:g} estimated hours · {len(draft.phases)} phases"
            ),
            change_note=change_note,
            total_hours=total_hours,
            hours_per_week=payload.hours_per_week,
            target_date=payload.target_date,
            saved=True,
            model=draft.model,
            estimate_source=estimate_source,
            phase_data=[phase.model_dump(mode="json") for phase in draft.phases],
        )
        db.add(roadmap)
        db.flush()

        for task in tasks:
            row = RoadmapTask(
                roadmap_id=roadmap.id,
                gap_id=task.get("gap_id") or gap.get("gap_id"),
                prerequisite_gap_id=task.get("prerequisite_gap_id"),
                phase=task["phase"],
                order_index=task["order_index"],
                title=task["title"],
                topic=task["topic"],
                exercise=task["exercise"],
                task_type=task["task_type"],
                is_prerequisite=task["is_prerequisite"],
                status=NOT_STARTED,
                current_level=gap.get("current_level") or "None",
                target_level=gap.get("target_level") or "Beginner",
                priority=gap.get("priority") or "Medium",
                curriculum_status=gap.get("coverage"),
                objective=task["topic"],
                milestone=task["milestone"],
                advice=task["advice"],
                est_duration=task["est_duration"],
                est_hours=task["est_hours"],
                estimate_source=task["estimate_source"],
            )
            db.add(row)
            db.flush()
            for link in task["links"]:
                db.add(
                    LearningLink(
                        task_id=row.id,
                        title=str(link["title"]),
                        url=str(link["url"]),
                        provider=str(link.get("provider") or ""),
                        level=str(link.get("level") or ""),
                        cost=str(link.get("cost") or ""),
                        tier=None,
                        kind=str(link.get("kind") or ""),
                        source=str(link.get("source") or ""),
                        duration=str(link.get("duration") or ""),
                        last_checked=str(link.get("last_checked") or ""),
                        checked=bool(link.get("checked", True)),
                    )
                )
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            existing_id = _existing_roadmap_id(db, user.id, job.id, gap["skill"])
            if existing_id:
                raise RoadmapConflict(existing_id) from exc
            raise
        return {"roadmap_id": roadmap.id, "version": roadmap.version, "saved": True}
