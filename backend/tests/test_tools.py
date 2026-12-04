"""Unit tests for the deterministic tools (no LLM, no network)."""

from types import SimpleNamespace

import pytest

from app import tools
from app.services.pdf import infer_course_years
from app.tools import deterministic

try:  # pytest puts the tests directory on sys.path
    from test_api import make_pdf
except ImportError:  # pragma: no cover - fallback when run as a package
    from tests.test_api import make_pdf


def _skill(name: str, level: str = "Intermediate", confidence: str = "High"):
    return SimpleNamespace(skill_name=name, level=level, confidence=confidence)


def test_parse_cv_tool_extracts_and_counts_pages():
    pdf = make_pdf(
        [
            "Aisyah Rahman",
            "Skills",
            "Python, SQL, Docker",
            "Education",
            "Bachelor of Computer Science",
        ]
    )
    parsed = tools.parse_cv(pdf)
    assert parsed.pages == 1
    assert parsed.text_chars > 0
    assert {"Python", "SQL", "Docker"} <= {skill["name"] for skill in parsed.skills}


def test_parse_curriculum_tool_extracts_titles_and_years():
    pdf = make_pdf(["Year 1", "Programming Practice", "Year 3", "Database Systems"])
    parsed = tools.parse_curriculum(pdf)
    by_name = {course["courseName"]: course["year"] for course in parsed.courses}
    assert by_name["Programming Practice"] == "Year 1"
    assert by_name["Database Systems"] == "Year 3"


def test_infer_course_years_from_group_headings():
    text = """
    MAIN COURSES
    Year 1
    Calculus
    Programming Language C
    Year 2
    Object-Oriented
    Programming-C++
    Year 3
    Advanced Issues of Artificial
    Intelligence (Natural Language
    Processing)
    Year 4
    Advanced Data Analysis
    """
    courses = [
        {"courseName": "Calculus", "year": None},
        {"courseName": "Programming Language C", "year": None},
        {"courseName": "Object-Oriented Programming-C++", "year": None},
        {"courseName": "Advanced Issues of Artificial Intelligence (Natural Language Processing)", "year": None},
        {"courseName": "Advanced Data Analysis", "year": None},
        {"courseName": "Already Known", "year": "Year 2"},
    ]

    by_name = {course["courseName"]: course["year"] for course in infer_course_years(text, courses)}

    assert by_name["Calculus"] == "Year 1"
    assert by_name["Programming Language C"] == "Year 1"
    assert by_name["Object-Oriented Programming-C++"] == "Year 2"
    assert by_name["Advanced Issues of Artificial Intelligence (Natural Language Processing)"] == "Year 3"
    assert by_name["Advanced Data Analysis"] == "Year 4"
    assert by_name["Already Known"] == "Year 2"


def test_normalize_skills_canonicalises_and_deduplicates():
    result = tools.normalize_skills(["python", "Python3", "powerbi", "SQL", "sql"])
    assert result == ["Python", "Power BI", "SQL"]


def test_extract_job_requirements_normalises_and_dedupes():
    posting = {
        "requirements": [
            {"skill": "python", "type": "required"},
            {"skill": "Python3", "type": "required"},
            {"skill": "power bi", "type": "preferred"},
            "Docker",
        ]
    }
    assert tools.extract_job_requirements(posting) == [
        {"skill": "Python", "type": "required"},
        {"skill": "Power BI", "type": "preferred"},
        {"skill": "Docker", "type": "required"},
    ]


def test_deduplicate_job_listings_by_url_and_company_title():
    postings = [
        {"company": "A", "title": "ML", "location": "KL", "originalUrl": "https://x/1/"},
        {"company": "A", "title": "ML", "location": "KL", "originalUrl": "https://x/1"},
        {"company": "A", "title": "ML", "location": "KL", "originalUrl": "https://x/2"},
        {"company": "B", "title": "DA", "location": "KL", "originalUrl": "https://x/3"},
    ]
    assert len(tools.deduplicate_job_listings(postings)) == 2


def test_validate_job_posting_states():
    active = tools.validate_job_posting(
        {
            "company": "A",
            "title": "ML Engineer",
            "originalUrl": "https://example.com/1",
            "requirements": [{"skill": "Python"}],
        }
    )
    assert active["valid"] is True
    assert active["status"] == "Verified active"

    expired = tools.validate_job_posting(
        {
            "company": "A",
            "title": "ML Engineer",
            "originalUrl": "https://example.com/1",
            "validationStatus": "Unverifiable / Expired",
            "requirements": [{"skill": "Python"}],
        }
    )
    assert expired["valid"] is False

    missing_url = tools.validate_job_posting(
        {"company": "A", "title": "ML", "requirements": [{"skill": "Python"}]}
    )
    assert missing_url["valid"] is False


def test_calculate_job_match_scores_in_python():
    result = tools.calculate_job_match(
        [{"skill": "Python", "type": "required"}],
        [_skill("Python", "Intermediate", "High")],
    )
    assert result.score == 80
    assert result.matched == ["Python"]


def test_rank_job_matches_active_first_then_score():
    jobs = [
        {"title": "expired-high", "validation_status": "Unverifiable / Expired", "match_score": 99, "date_found": "2026-12-01"},
        {"title": "active-low", "validation_status": "Verified active", "match_score": 10, "date_found": "2026-12-01"},
        {"title": "active-high", "validation_status": "Verified active", "match_score": 90, "date_found": "2026-12-01"},
    ]
    ranked = tools.rank_job_matches(jobs)
    assert [job["title"] for job in ranked] == ["active-high", "active-low", "expired-high"]


def test_analyze_skill_demand_uses_pandas_percentages():
    groups = [
        [{"skill": "python3", "type": "required"}, {"skill": "SQL", "type": "preferred"}],
        [{"skill": "Python", "type": "required"}],
        [{"skill": "Python", "type": "required"}],
    ]
    stats = tools.analyze_skill_demand(groups)
    by_skill = {row["skill"]: row for row in stats}
    assert by_skill["Python"]["listingCount"] == 3
    assert by_skill["Python"]["demandPct"] == 100
    assert by_skill["Python"]["requirementType"] == "required"
    assert by_skill["Python"]["requiredCount"] == 3
    assert by_skill["SQL"]["demandPct"] == 33
    assert by_skill["SQL"]["requirementType"] == "preferred"
    assert by_skill["SQL"]["preferredCount"] == 1


def test_check_sample_size_warns_below_threshold():
    low = tools.check_sample_size(8)
    assert low["isLow"] is True
    assert low["confidence"] == "Low"
    assert "Low sample size" in low["warning"]

    ok = tools.check_sample_size(30)
    assert ok["isLow"] is False
    assert ok["confidence"] == "Medium"
    assert ok["warning"] == ""


def test_compute_gap_priority_formula():
    priority, score, reason = tools.compute_gap_priority(60, "required", "None", "Intermediate")
    assert priority == "High"
    assert score == pytest.approx(0.6 * 1.0 * 2)
    assert "60% demand" in reason

    _p, boosted_score, boosted_reason = tools.compute_gap_priority(
        60, "required", "None", "Intermediate", is_prerequisite=True
    )
    assert boosted_score == pytest.approx(0.6 * 1.0 * 2 + 0.12)
    assert "prerequisite" in boosted_reason.lower()

    no_demand_p, _s, no_demand_reason = tools.compute_gap_priority(
        None, "preferred", "None", "Beginner"
    )
    assert no_demand_p == "Low"
    assert "preferred flag" in no_demand_reason


def test_calculate_job_match_considers_experience_and_education():
    reqs = [{"skill": "Python", "type": "required"}]
    skills = [_skill("Python", "Intermediate", "High")]
    entry_match = tools.calculate_job_match(
        reqs,
        skills,
        experience_level="0 to 1 year · Bachelor's in Computing",
        user_education="BSc Computer Science",
        study_status="studying",
    )
    senior_match = tools.calculate_job_match(
        reqs,
        skills,
        experience_level="3+ years experience · PhD required",
        user_education="BSc Computer Science",
        study_status="studying",
    )
    assert entry_match.score > senior_match.score


def test_classify_coverage_four_statuses():
    courses = [
        {"courseName": "Advanced SQL", "year": "Year 2"},
        {"courseName": "Python Programming", "year": "Year 4"},
        {"courseName": "Deployment Engineering", "year": "Year 2"},
    ]
    covered = tools.classify_coverage({"skill": "SQL", "courses": courses}, "Year 3")
    scheduled = tools.classify_coverage({"skill": "Python", "courses": courses}, "Year 3")
    unclear = tools.classify_coverage({"skill": "Docker", "courses": courses}, "Year 3")
    missing = tools.classify_coverage({"skill": "Tableau", "courses": courses}, "Year 3")

    assert covered.status == "Covered"
    assert scheduled.status == "Scheduled for a later year"
    assert unclear.status == "Unclear"
    assert missing.status == "Not found in the provided curriculum"


def test_check_link_handles_reachable_and_failure(monkeypatch):
    class Response:
        status_code = 200

    monkeypatch.setattr(deterministic.httpx, "get", lambda *a, **k: Response())
    assert tools.check_link("https://example.com")["reachable"] is True

    def boom(*args, **kwargs):
        raise RuntimeError("offline")

    monkeypatch.setattr(deterministic.httpx, "get", boom)
    failure = tools.check_link("https://example.com")
    assert failure["reachable"] is False
    assert failure["statusCode"] is None


def test_update_progress_recalculates_hours():
    tasks = [
        {"id": "a", "status": "not_started", "estHours": 4, "phase": "Phase 1"},
        {"id": "b", "status": "not_started", "estHours": 6, "phase": "Phase 1"},
    ]
    result = tools.update_progress(tasks, task_id="a", marking="already_know")
    assert result["task"]["status"] == "completed_self_reported"
    assert result["totalHours"] == 6
    assert result["activeTasks"] == 1

    undone = tools.update_progress(result["tasks"], task_id="a", marking="need_study")
    assert undone["totalHours"] == 10
