"""LangGraph nodes for the fixed PRD §8.5 assessment flow.

The orchestrator is a plain graph, not an LLM agent. Nodes:
plan -> profile -> market -> (curriculum if courses) -> validator
     -> retry (once) -> market, or coach -> finalize.

Nodes are synchronous on purpose: LangGraph's custom stream writer is attached
to the synchronous streaming context, and the pipeline bridges it to async SSE
from a worker thread.

Every node is wrapped so an exception becomes a node error event and a route to
finalize, rather than a crashed run.
"""

from __future__ import annotations

import json
from typing import Any

from app.agents import memory
from app.agents.llm import llm_available, run_structured_agent
from app.agents.prompts import (
    CAREER_COACH,
    EVIDENCE_VALIDATOR,
    MARKET_INTELLIGENCE,
    PROFILE_ANALYST,
)
from app.agents.schemas import (
    CareerCoachOutput,
    EvidenceValidationOutput,
    MarketIntelligenceOutput,
    ProfileAnalysisOutput,
)
from app.agents.state import AgentState, emit
from app.agents.tools import COACH_TOOLS, MARKET_TOOLS, PROFILE_TOOLS
from app.core.config import get_settings
from app.db.base import SessionLocal
from app.db.models import (
    AnalysisRun,
    CurriculumMapping,
    JobListing,
    Roadmap,
    SkillGap,
    User,
    utcnow,
)
from app.services.assessment import (
    ROLE_LABELS,
    apply_evidence_progress,
    coaching_snapshot,
    map_curriculum_for_run,
    retry_run_assessment,
    run_assessment,
)
from app.services.coverage import NOT_FOUND
from app.services.roadmap_validation import ESTIMATE_SOURCES


def _agent_notes_enabled() -> bool:
    return llm_available() and get_settings().llm_agent_notes


def _dumps(value: Any, limit: int = 9000) -> str:
    try:
        return json.dumps(value, default=str)[:limit]
    except Exception:  # noqa: BLE001
        return str(value)[:limit]


def _load_run(run_id: str) -> tuple[AnalysisRun | None, User | None]:
    with SessionLocal() as db:
        run = db.get(AnalysisRun, run_id)
        user = db.get(User, run.user_id) if run and run.user_id else None
        if user is not None:
            # Touch relationships while the session is open.
            _ = (user.skills, user.projects, user.courses)
        return run, user


def _update_result(run_id: str, **updates: Any) -> dict[str, Any]:
    with SessionLocal() as db:
        run = db.get(AnalysisRun, run_id)
        if run is None:
            return {}
        result = dict(run.result or {})
        for key, value in updates.items():
            result[key] = value
        run.result = result
        run.updated_at = utcnow()
        db.commit()
        return result


def _base_state(run_id: str) -> dict[str, Any]:
    run, user = _load_run(run_id)
    if run is None or user is None:
        return {"run_id": run_id, "error": "Run or user not found"}
    role_family = user.role_family or "ai-ml"
    return {
        "run_id": run_id,
        "user_id": user.id,
        "kind": run.kind,
        "role_family": role_family,
        "role_label": user.target_role
        or ROLE_LABELS.get(role_family)
        or role_family.replace("-", " ").replace("_", " ").title(),
        "skill_count": len(user.skills),
        "course_count": len(user.courses),
        "retry_count": 0,
        "warnings": [],
        "node_errors": [],
    }


# --------------------------------------------------------------------------- #
# Orchestrator (rule-based, not an LLM)
# --------------------------------------------------------------------------- #
def plan_node(state: AgentState) -> dict[str, Any]:
    emit(
        "orchestrator",
        "plan",
        "running",
        f"Planning a {str(state.get('kind', 'full_assessment')).replace('_', ' ')} for {state.get('role_label')}.",
        {
            "kind": state.get("kind"),
            "skills": state.get("skill_count", 0),
            "docs": "cv+curriculum" if state.get("course_count") else "cv",
            "llm": "enabled" if llm_available() else "deterministic",
        },
    )
    mode = "cv_curriculum" if state.get("course_count") else "cv_only"
    emit(
        "orchestrator",
        "plan",
        "done",
        "Workflow planned.",
        {"mode": mode, "fixedFlow": True},
    )
    return {"mode": mode, "retry_count": 0, "warnings": [], "node_errors": []}


# --------------------------------------------------------------------------- #
# Profile Analyst
# --------------------------------------------------------------------------- #
def profile_node(state: AgentState) -> dict[str, Any]:
    run_id = state["run_id"]
    try:
        emit(
            "profile_analyst",
            "profile",
            "running",
            f"Reading {state.get('skill_count', 0)} confirmed skill(s).",
            {"skills": state.get("skill_count", 0)},
        )
        run, user = _load_run(run_id)
        if run is None or user is None:
            raise ValueError("Run or user not found")

        promoted: list[str] = []
        if state.get("kind") == "reassess":
            promoted = apply_evidence_progress(user.id)

        skills = [
            {
                "skill": skill.skill_name,
                "level": skill.level,
                "evidenceType": skill.evidence_type,
                "confidence": skill.confidence,
                "confirmed": skill.confirmed,
                "note": skill.evidence_note,
            }
            for skill in user.skills
        ]
        projects = [
            {"name": project.name, "technologies": project.technologies, "link": project.link}
            for project in user.projects
        ]
        courses = [
            {"courseName": course.name, "year": course.year} for course in user.courses
        ]

        summary = (
            f"{len(skills)} confirmed skill(s), {len(projects)} project(s)"
            + (f", {len(courses)} course(s)." if courses else ", CV-only mode.")
        )
        if promoted:
            summary += f" Promoted {len(promoted)} evidence-linked skill(s)."

        llm_profile: ProfileAnalysisOutput | None = None
        if _agent_notes_enabled():
            memories = memory.load_long_term(user.id)
            episodes = memory.load_episodes(user.id)
            prompt = _dumps(
                {
                    "mode": "cv_curriculum" if courses else "cv_only",
                    "education": user.education,
                    "studyStatus": user.study_status,
                    "currentYear": user.current_year,
                    "targetRole": user.target_role,
                    "skills": skills,
                    "projects": projects,
                    "courses": courses,
                    "promoted": promoted,
                    "longTermMemory": memories,
                    "episodicMemory": episodes,
                }
            )
            llm_profile = run_structured_agent(
                schema=ProfileAnalysisOutput,
                system_prompt=PROFILE_ANALYST,
                user_prompt=prompt,
                tools=PROFILE_TOOLS,
            )

        output = llm_profile or ProfileAnalysisOutput(
            mode="cv_curriculum" if courses else "cv_only",
            summary=summary,
            skills=[
                {
                    "skill": skill["skill"],
                    "evidence_type": skill["evidenceType"],
                    "confidence": skill["confidence"],
                    "rationale": skill["note"] or "Confirmed in the profile.",
                }
                for skill in skills
            ],
            warnings=[],
        )

        profile = {
            **output.model_dump(by_alias=False),
            "promoted": promoted,
            "llm": bool(llm_profile),
        }
        emit(
            "profile_analyst",
            "profile",
            "done",
            output.summary,
            {
                "promoted": promoted,
                "skills": len(skills),
                "mode": output.mode,
                "llm": bool(llm_profile),
            },
        )
        return {"profile": profile}
    except Exception as exc:  # noqa: BLE001 - route errors to finalize
        emit("profile_analyst", "profile", "failed", str(exc))
        return {"error": str(exc), "node_errors": [*state.get("node_errors", []), str(exc)]}


# --------------------------------------------------------------------------- #
# Market Intelligence
# --------------------------------------------------------------------------- #
def _market_digest(run_id: str) -> dict[str, Any]:
    with SessionLocal() as db:
        run = db.get(AnalysisRun, run_id)
        result = dict(run.result or {}) if run else {}
        jobs = db.query(JobListing).filter(JobListing.run_id == run_id).all()
        postings = [
            {
                "title": job.title,
                "company": job.company,
                "location": job.location,
                "validationStatus": job.retrieval_status,
                "requirements": [
                    {"skill": requirement.skill_name, "type": requirement.requirement_type}
                    for requirement in job.requirements
                ],
            }
            for job in jobs[:10]
        ]
    return {
        "provider": result.get("provider"),
        "validPostings": result.get("validPostings"),
        "jobCount": result.get("jobCount"),
        "demand": result.get("demand", [])[:12],
        "validator": result.get("validator", {}),
        "postings": postings,
    }


def market_node(state: AgentState) -> dict[str, Any]:
    run_id = state["run_id"]
    try:
        emit(
            "market_intelligence",
            "search",
            "running",
            "Fetching entry-level postings from permitted sources.",
            {"retry": state.get("retry_count", 0) > 0},
        )
        if state.get("retry_count", 0) > 0:
            result = retry_run_assessment(run_id)
        else:
            result = run_assessment(run_id)

        emit(
            "market_intelligence",
            "search",
            "done",
            f"Fetched {result['jobCount']} posting(s) via {result['provider']}.",
            {
                "postings": result["jobCount"],
                "valid": result["validPostings"],
                "provider": result["provider"],
                "byFixture": result["byFixture"],
            },
        )
        emit(
            "market_intelligence",
            "extract",
            "done",
            "Requirements extracted, normalised and deduplicated.",
            {"valid": result["validPostings"]},
        )
        emit(
            "tool.calculate_job_match",
            "ranking",
            "done",
            "Postings scored and ranked deterministically.",
            {"jobs": result["jobCount"]},
        )

        llm_market: MarketIntelligenceOutput | None = None
        if _agent_notes_enabled():
            digest = _market_digest(run_id)
            llm_market = run_structured_agent(
                schema=MarketIntelligenceOutput,
                system_prompt=MARKET_INTELLIGENCE,
                user_prompt=_dumps(digest),
                tools=MARKET_TOOLS,
                task="extraction",
            )

        agent_notes = {
            "summary": llm_market.summary if llm_market else "Deterministic market analysis.",
            "observations": [item.model_dump() for item in llm_market.observations]
            if llm_market
            else [],
            "risks": llm_market.risks if llm_market else [],
            "sourceNotes": llm_market.source_notes if llm_market else [],
            "llm": bool(llm_market),
        }
        _update_result(run_id, agentNotes={"market": agent_notes})
        emit(
            "market_intelligence",
            "analyse",
            "done",
            "Market analysis ready.",
            {"llm": bool(llm_market), "risks": len(agent_notes["risks"])},
        )
        return {"assessment": result, "market": agent_notes}
    except Exception as exc:  # noqa: BLE001
        emit("market_intelligence", "search", "failed", str(exc))
        return {"error": str(exc), "node_errors": [*state.get("node_errors", []), str(exc)]}


# --------------------------------------------------------------------------- #
# Profile Analyst — curriculum mode
# --------------------------------------------------------------------------- #
def curriculum_node(state: AgentState) -> dict[str, Any]:
    run_id = state["run_id"]
    try:
        emit(
            "profile_analyst",
            "curriculum",
            "running",
            f"Preparing {state.get('course_count', 0)} course(s) for coverage mapping.",
            {"courses": state.get("course_count", 0)},
        )
        mapping = map_curriculum_for_run(run_id)

        llm_profile: ProfileAnalysisOutput | None = None
        if _agent_notes_enabled():
            run, user = _load_run(run_id)
            courses = [
                {"courseName": course.name, "year": course.year}
                for course in (user.courses if user else [])
            ]
            llm_profile = run_structured_agent(
                schema=ProfileAnalysisOutput,
                system_prompt=PROFILE_ANALYST,
                user_prompt=_dumps(
                    {
                        "mode": "cv_curriculum",
                        "courses": courses,
                        "currentYear": user.current_year if user else None,
                        "mappingStatuses": mapping.get("statuses", {}),
                    }
                ),
                tools=PROFILE_TOOLS,
            )

        notes = (
            [item.model_dump() for item in llm_profile.curriculum_notes]
            if llm_profile
            else []
        )
        _update_result(
            run_id,
            curriculumMapping={**mapping, "llmNotes": notes},
        )
        emit(
            "profile_analyst",
            "curriculum",
            "done",
            f"Mapped {mapping.get('mapped', 0)} requirement(s) to course titles.",
            {
                "mapped": mapping.get("mapped", 0),
                "statuses": mapping.get("statuses", {}),
                "llm": bool(llm_profile),
            },
        )
        return {"profile": {**state.get("profile", {}), "curriculum": mapping}}
    except Exception as exc:  # noqa: BLE001
        emit("profile_analyst", "curriculum", "failed", str(exc))
        return {"error": str(exc), "node_errors": [*state.get("node_errors", []), str(exc)]}


# --------------------------------------------------------------------------- #
# Evidence Validator (rules first; LLM only when ambiguous)
# --------------------------------------------------------------------------- #
def _validator_rules(run_id: str, retry_count: int) -> dict[str, Any]:
    """Rule-first audit of statistics, sources, wording and saved roadmaps."""
    with SessionLocal() as db:
        run = db.get(AnalysisRun, run_id)
        result = dict(run.result or {}) if run else {}
        jobs = db.query(JobListing).filter(JobListing.run_id == run_id).all()
        job_ids = [job.id for job in jobs]
        gaps = (
            db.query(SkillGap).filter(SkillGap.job_id.in_(job_ids)).all()
            if job_ids
            else []
        )
        requirement_ids = [
            requirement.id for job in jobs for requirement in job.requirements
        ]
        mappings = (
            db.query(CurriculumMapping)
            .filter(CurriculumMapping.requirement_id.in_(requirement_ids))
            .all()
            if requirement_ids
            else []
        )
        roadmaps = (
            db.query(Roadmap)
            .filter(Roadmap.saved.is_(True), Roadmap.job_id.in_(job_ids))
            .all()
            if job_ids
            else []
        )

    validator = dict(result.get("validator") or {})
    valid = int(result.get("validPostings") or 0)
    unverifiable = int(result.get("unverifiable") or 0)
    missing_urls = int(validator.get("missingUrls") or 0)
    job_count = int(result.get("jobCount") or 0)
    scope = str(
        result.get("searchLocation") or result.get("locationPreference") or ""
    ).strip()
    source = str(result.get("provider") or "").strip()
    period = str(result.get("searchedAt") or "").strip()

    issues: list[str] = list(validator.get("warnings") or [])
    removed: list[str] = []

    # 1. Every statistic needs N, source, period and search scope.
    demand: list[dict[str, Any]] = []
    for row in result.get("demand") or []:
        missing = [
            key
            for key in ("n", "source", "period", "scope")
            if row.get(key) in (None, "")
        ]
        if missing:
            removed.append(
                f"Removed unsupported statistic for '{row.get('skill') or 'unknown'}': "
                f"missing {', '.join(missing)}."
            )
            continue
        demand.append(row)
    if removed:
        issues.extend(removed)
    if not source or not period or not scope:
        issues.append(
            "The run is missing a search source, period or location scope."
        )

    # 2. Every job, gap and curriculum mapping must have a source.
    no_job_source = [
        job
        for job in jobs
        if not job.original_url or not job.source or not (job.date_found or job.posting_date)
    ]
    if no_job_source:
        issues.append(
            f"{len(no_job_source)} posting(s) are missing a URL, source or date."
        )
    no_gap_source = [
        gap for gap in gaps if not (gap.demand_citation or gap.reason)
    ]
    if no_gap_source:
        issues.append(
            f"{len(no_gap_source)} gap(s) have no demand citation or reason."
        )
    no_mapping_source = [
        mapping
        for mapping in mappings
        if not mapping.course_id or not mapping.requirement_id
    ]
    if no_mapping_source:
        issues.append(
            f"{len(no_mapping_source)} curriculum mapping(s) have no course or requirement source."
        )

    # 3. Curriculum wording must use the exact "not found" phrase.
    bad_wording = [
        mapping.coverage_status
        for mapping in mappings
        if "not found" in str(mapping.coverage_status or "").lower()
        and mapping.coverage_status != NOT_FOUND
    ]
    if bad_wording:
        issues.append(
            "Curriculum wording must use 'Not found in the provided curriculum'."
        )

    # 4. Saved per-skill roadmaps: one skill, 3-4 phases, labelled positive hours.
    for roadmap in roadmaps:
        if not roadmap.skill_name:
            continue  # the legacy multi-skill roadmap is not a per-skill plan
        phases = {task.phase for task in roadmap.tasks}
        if not 3 <= len(phases) <= 4:
            issues.append(
                f"Saved roadmap for '{roadmap.skill_name}' has {len(phases)} phase(s); expected 3-4."
            )
        if not roadmap.tasks:
            issues.append(f"Saved roadmap for '{roadmap.skill_name}' has no tasks.")
        for task in roadmap.tasks:
            if not task.est_hours or task.est_hours <= 0:
                issues.append(
                    f"Saved roadmap task '{task.title}' has no positive hour estimate."
                )
            if task.estimate_source not in ESTIMATE_SOURCES:
                issues.append(
                    f"Saved roadmap task '{task.title}' has an unlabelled hour estimate."
                )
            if (
                task.gap_id
                and roadmap.gap_id
                and task.gap_id != roadmap.gap_id
            ):
                issues.append(
                    f"Saved roadmap task '{task.title}' belongs to another gap."
                )
            for link in task.links:
                if not str(link.url or "").lower().startswith(("http://", "https://")):
                    issues.append(
                        f"Saved roadmap task '{task.title}' has a broken link URL."
                    )
                if not link.checked:
                    issues.append(
                        f"Saved roadmap task '{task.title}' has a link that failed check_link."
                    )

    if job_count == 0:
        issues.append("No postings were retrieved.")
    if valid == 0:
        issues.append("No valid postings; demand claims cannot be supported.")
    if missing_urls:
        issues.append(f"{missing_urls} posting(s) have no original URL.")
    if unverifiable and valid < 30:
        issues.append("Unverifiable postings dominate a small sample.")

    settings = get_settings()
    offline_empty = job_count == 0 and (
        bool(result.get("byFixture")) or not (settings.serpapi_api_key or settings.search_api_key)
    )
    market_blocking = (
        (not offline_empty and (job_count == 0 or valid == 0))
        or missing_urls > 0
        or bool(no_job_source)
        or bool(no_gap_source)
    )
    curriculum_blocking = bool(no_mapping_source) or bool(bad_wording)
    blocking = market_blocking or curriculum_blocking
    ambiguous = (30 > valid > 0) or (unverifiable > 0 and valid >= 30)
    responsible_stage = "market" if market_blocking else (
        "curriculum" if curriculum_blocking else "none"
    )
    repair_issues: list[dict[str, str]] = []
    if job_count == 0 or valid == 0 or missing_urls or no_job_source or no_gap_source:
        repair_issues.append({
            "code": "MARKET_EVIDENCE_INVALID",
            "responsibleStage": "market",
            "repairAction": "rerun_market_assessment_once_then_warn",
            "message": "Job evidence, requirements or source metadata needs correction.",
        })
    if no_mapping_source or bad_wording:
        repair_issues.append({
            "code": "CURRICULUM_MAPPING_INVALID",
            "responsibleStage": "curriculum",
            "repairAction": "rerun_curriculum_mapping_once_then_warn",
            "message": "Curriculum mapping source or coverage wording needs correction.",
        })
    if removed:
        repair_issues.append({
            "code": "UNSOURCED_STATISTIC_REMOVED",
            "responsibleStage": "validator",
            "repairAction": "remove_claim_and_warn",
            "message": "A statistic missing N, source, period or scope was removed.",
        })
    decision = "retry" if blocking and retry_count < 1 else ("warn" if issues else "pass")

    if blocking or valid < 30 or job_count == 0:
        confidence = "Low"
    elif issues or unverifiable:
        confidence = "Medium"
    else:
        confidence = "High"

    # Persist the cleaned statistics; never keep a claim without N/source/period/scope.
    if removed:
        with SessionLocal() as db:
            row = db.get(AnalysisRun, run_id)
            if row is not None:
                payload = dict(row.result or {})
                payload["demand"] = demand
                row.result = payload
                db.commit()

    return {
        "decision": decision,
        "responsibleStage": responsible_stage,
        "repairAction": (
            "rerun_market_assessment" if responsible_stage == "market" else
            "rerun_curriculum_mapping" if responsible_stage == "curriculum" else
            "remove_claim_or_warn"
        ),
        "repairIssues": repair_issues,
        "confidence": confidence,
        "issues": list(dict.fromkeys(issues)),
        "ruleBlocking": blocking,
        "ambiguous": ambiguous,
        "validPostings": valid,
        "unverifiable": unverifiable,
        "jobCount": job_count,
        "retryCount": retry_count,
        "llmNotes": "",
        "claimsRemoved": removed,
    }


def validator_node(state: AgentState) -> dict[str, Any]:
    run_id = state["run_id"]
    try:
        emit(
            "evidence_validator",
            "audit",
            "running",
            "Auditing sources, sample size and coverage wording.",
            {"threshold": 30},
        )
        retry_count = int(state.get("retry_count", 0))
        verdict = _validator_rules(run_id, retry_count)

        llm_review: EvidenceValidationOutput | None = None
        if _agent_notes_enabled() and verdict["ambiguous"]:
            llm_review = run_structured_agent(
                schema=EvidenceValidationOutput,
                system_prompt=EVIDENCE_VALIDATOR,
                user_prompt=_dumps(
                    {
                        "rules": verdict,
                        "validPostings": verdict["validPostings"],
                        "unverifiable": verdict["unverifiable"],
                        "sampleThreshold": 30,
                    }
                ),
            )
            if llm_review:
                verdict["llmNotes"] = llm_review.notes
                verdict["issues"] = list(
                    dict.fromkeys([*verdict["issues"], *llm_review.issues])
                )
                if llm_review.issues and verdict["confidence"] == "High":
                    verdict["confidence"] = "Medium"

        status = (
            "warning"
            if verdict["decision"] in {"warn", "retry"}
            else "done"
        )
        emit(
            "evidence_validator",
            "audit",
            status,
            f"Validator decision: {verdict['decision']}.",
            {
                "decision": verdict["decision"],
                "confidence": verdict["confidence"],
                "warnings": verdict["issues"],
                "retryCount": retry_count,
                "responsibleStage": verdict.get("responsibleStage", "market"),
                "repairAction": verdict.get("repairAction", "rerun_market_assessment_once_then_warn"),
                "repairIssues": verdict.get("repairIssues", []),
                "llm": bool(llm_review),
            },
        )
        _update_result(
            run_id,
            validator={
                **(state.get("assessment", {}) or {}).get("validator", {}),
                "decision": verdict["decision"],
                "confidence": verdict["confidence"],
                "issues": verdict["issues"],
                "warnings": verdict["issues"],
                "retryCount": retry_count,
                "ruleBlocking": verdict["ruleBlocking"],
                "llm": bool(llm_review),
                "llmNotes": verdict["llmNotes"],
                "claimsRemoved": verdict["claimsRemoved"],
            },
        )
        return {"validator": verdict}
    except Exception as exc:  # noqa: BLE001
        emit("evidence_validator", "audit", "failed", str(exc))
        return {"error": str(exc), "node_errors": [*state.get("node_errors", []), str(exc)]}


def retry_node(state: AgentState) -> dict[str, Any]:
    """Retry only the stage responsible for the failed evidence."""
    retry_count = int(state.get("retry_count", 0)) + 1
    validator = state.get("validator") or {}
    retry_stage = str(validator.get("responsibleStage") or "market")
    if retry_stage not in {"market", "curriculum"}:
        retry_stage = "market"
    emit(
        "orchestrator",
        "retry",
        "running",
        f"Validator requested one retry of the {retry_stage} stage.",
        {"retryCount": retry_count, "repairAction": validator.get("repairAction")},
    )
    return {
        "retry_count": retry_count,
        "retry_stage": retry_stage,
        "warnings": [*state.get("warnings", []), "Validator retry triggered."],
    }


# --------------------------------------------------------------------------- #
# Career Coach
# --------------------------------------------------------------------------- #
def coach_node(state: AgentState) -> dict[str, Any]:
    run_id = state["run_id"]
    try:
        emit("career_coach", "coach", "running", "Turning gaps into a learning plan.")
        snapshot = coaching_snapshot(run_id)

        llm_coach: CareerCoachOutput | None = None
        if _agent_notes_enabled():
            llm_coach = run_structured_agent(
                schema=CareerCoachOutput,
                system_prompt=CAREER_COACH,
                user_prompt=_dumps(snapshot),
                tools=COACH_TOOLS,
            )

        tasks = snapshot.get("tasks", [])
        coaching = {
            "headline": llm_coach.headline if llm_coach else snapshot.get("headline", ""),
            "advice": [item.model_dump() for item in llm_coach.advice]
            if llm_coach
            else [
                {
                    "focus": task["title"],
                    "action": task["objective"],
                    "why": task["advice"],
                    "evidence": task["milestone"],
                }
                for task in tasks[:4]
            ],
            "nextProject": llm_coach.next_project
            if llm_coach
            else (tasks[0]["milestone"] if tasks else ""),
            "warnings": llm_coach.warnings if llm_coach else snapshot.get("warnings", []),
            "focusSkills": [task["title"] for task in tasks[:6]],
            "llm": bool(llm_coach),
        }
        _update_result(run_id, coaching=coaching)
        emit(
            "career_coach",
            "coach",
            "done",
            coaching["headline"] or "Coaching summary ready.",
            {"focusSkills": coaching["focusSkills"], "llm": bool(llm_coach)},
        )
        return {"coaching": coaching}
    except Exception as exc:  # noqa: BLE001
        emit("career_coach", "coach", "failed", str(exc))
        return {"error": str(exc), "node_errors": [*state.get("node_errors", []), str(exc)]}


# --------------------------------------------------------------------------- #
# Finalize
# --------------------------------------------------------------------------- #
def finalize_node(state: AgentState) -> dict[str, Any]:
    run_id = state["run_id"]
    warnings = list(dict.fromkeys(state.get("warnings", [])))

    try:
        run, user = _load_run(run_id)
        validator = state.get("validator", {})
        if validator.get("decision") == "warn":
            warnings.extend(validator.get("issues", []))
            warnings.append("Claims kept only with warnings; no score was changed.")
        if state.get("error"):
            warnings.append(f"Pipeline ended with an error: {state['error']}")

        updates: dict[str, Any] = {
            "graph": {
                "engine": "langgraph",
                "flow": "PRD §8.5",
                "mode": state.get("mode"),
                "retryCount": state.get("retry_count", 0),
                "nodeErrors": state.get("node_errors", []),
                "llm": llm_available(),
            },
            "warnings": list(dict.fromkeys(warnings)),
        }
        if state.get("kind") == "reassess":
            promoted = list((state.get("profile") or {}).get("promoted") or [])
            existing_result = (run.result or {}) if run else {}
            new_postings = list(existing_result.get("newPostings") or [])
            parts: list[str] = []
            if new_postings:
                parts.append(f"Found {len(new_postings)} new matching posting(s) since your last run.")
            else:
                parts.append("No new postings found compared with your previous search.")
            if promoted:
                parts.append(
                    f"Promoted {len(promoted)} skill(s) from evidence-linked roadmap tasks: {', '.join(promoted)}."
                )
            else:
                parts.append("No new evidence-linked roadmap tasks were promoted.")
            if user is not None:
                with SessionLocal() as db:
                    prev_rm = (
                        db.query(Roadmap)
                        .filter(Roadmap.user_id == user.id, Roadmap.saved.is_(True))
                        .order_by(Roadmap.updated_at.desc())
                        .first()
                    )
                    if prev_rm is not None:
                        parts.append(
                            f"Compared against saved roadmap v{prev_rm.version} ({prev_rm.skill_name or 'roadmap'}): {prev_rm.summary}."
                        )
            updates["promotedSkills"] = promoted
            updates["reassessSummary"] = " ".join(parts)
        data = _update_result(run_id, **updates)

        if user is not None:
            memory.record_episode(
                user_id=user.id,
                run_id=run_id,
                agent="orchestrator",
                content={
                    "kind": state.get("kind"),
                    "mode": state.get("mode"),
                    "jobCount": data.get("jobCount"),
                    "validPostings": data.get("validPostings"),
                    "confidence": (data.get("validator") or {}).get("confidence"),
                    "warnings": updates["warnings"][:6],
                    "coaching": data.get("coaching", {}).get("headline"),
                },
            )
            memory.upsert_long_term(
                user.id,
                "career_coach",
                "latest_focus",
                {
                    "runId": run_id,
                    "headline": (data.get("coaching") or {}).get("headline", ""),
                    "focusSkills": (data.get("coaching") or {}).get("focusSkills", []),
                },
            )

        with SessionLocal() as db:
            row = db.get(AnalysisRun, run_id)
            if row is not None:
                row.status = "completed"
                row.error = None
                row.completed_at = utcnow()
                row.updated_at = utcnow()
                db.commit()

        emit(
            "orchestrator",
            "result",
            "done",
            f"{data.get('jobCount', 0)} ranked posting(s) ready; select one for gaps.",
            {
                "jobCount": data.get("jobCount", 0),
                "validPostings": data.get("validPostings", 0),
                "confidence": (data.get("validator") or {}).get("confidence"),
                "newPostings": len(data.get("newPostings", [])),
                "warnings": updates["warnings"],
                "retryCount": state.get("retry_count", 0),
            },
        )
        return {"done": True, "warnings": updates["warnings"]}
    except Exception as exc:  # noqa: BLE001
        emit("orchestrator", "result", "failed", str(exc))
        return {"error": str(exc), "done": False}


# --------------------------------------------------------------------------- #
# Routing (error handling + conditional retry)
# --------------------------------------------------------------------------- #
def route_after_profile(state: AgentState) -> str:
    return "finalize" if state.get("error") else "market"


def route_after_market(state: AgentState) -> str:
    if state.get("error"):
        return "finalize"
    return "curriculum" if state.get("course_count") else "validator"


def route_after_curriculum(state: AgentState) -> str:
    return "finalize" if state.get("error") else "validator"


def route_after_validator(state: AgentState) -> str:
    if state.get("error"):
        return "finalize"
    validator = state.get("validator") or {}
    if validator.get("decision") == "retry" and int(state.get("retry_count", 0)) < 1:
        return "retry"
    return "finalize"


def route_after_retry(state: AgentState) -> str:
    return "curriculum" if state.get("retry_stage") == "curriculum" else "market"


def route_after_coach(state: AgentState) -> str:
    return "finalize"
