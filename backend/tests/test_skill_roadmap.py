"""Per-skill roadmap tests: one skill per draft, LLM estimates, save/discard."""

from __future__ import annotations

from app.agents.schemas import (
    SkillRoadmapLinkCandidate,
    SkillRoadmapOutput,
    SkillRoadmapPhaseOutput,
    SkillRoadmapTaskOutput,
)
from app.services import skill_roadmap


def _user_and_job(client, name="Roadmap Student", role_family="ai-ml"):
    payload = {
        "name": name,
        "studyStatus": "studying",
        "currentYear": "Year 3",
        "targetRole": "Junior AI Engineer",
        "roleFamily": role_family,
        "skills": [
            {
                "name": "Python",
                "level": "Intermediate",
                "evidenceType": "Project evidence",
                "confidence": "High",
                "confirmed": True,
            }
        ],
    }
    user = client.post("/api/users", json=payload).json()
    client.post(
        f"/api/users/{user['id']}/confirm", json={"profile": True, "curriculum": False}
    )
    run_id = client.post("/api/runs", json={"userId": user["id"]}).json()["id"]
    with client.stream("GET", f"/api/runs/{run_id}/events") as response:
        "".join(response.iter_text())
    jobs = client.get(f"/api/runs/{run_id}/jobs").json()["jobs"]
    job = jobs[0]
    gaps = client.get(f"/api/jobs/{job['id']}/gaps").json()["gaps"]
    return user, job, gaps


def _actionable(gaps):
    return [gap for gap in gaps if gap["gapType"] != "scheduled"]


def _generate(client, job, skill):
    return client.post(
        f"/api/jobs/{job['id']}/roadmap", json={"skillName": skill}
    )


def test_generation_is_one_skill_and_does_not_write(client):
    _user, job, gaps = _user_and_job(client, "Draft Student")
    selected = _actionable(gaps)
    assert len(selected) >= 2

    first = _generate(client, job, selected[0]["skill"])
    assert first.status_code == 200, first.text
    draft = first.json()
    assert draft["skill"].lower() == selected[0]["skill"].lower()
    assert 3 <= len(draft["phases"]) <= 4
    assert draft["saved"] is False
    assert all(
        task["estHours"] > 0 for phase in draft["phases"] for task in phase["tasks"]
    )
    expected_total = round(
        sum(task["estHours"] for phase in draft["phases"] for task in phase["tasks"]), 1
    )
    assert draft["totalHours"] == expected_total
    assert draft["confidence"] in {"Low", "Medium", "High"}
    assert isinstance(draft["warnings"], list)
    assert all(
        task["estimateSource"] in {"llm_estimate", "template_estimate"}
        for phase in draft["phases"]
        for task in phase["tasks"]
    )

    missing = client.get(f"/api/jobs/{job['id']}/roadmap", params={"skill": draft["skill"]})
    assert missing.status_code == 404  # draft did not write

    # A second generation for a different skill stays independent.
    second = _generate(client, job, selected[1]["skill"])
    assert second.status_code == 200, second.text
    assert second.json()["skill"].lower() == selected[1]["skill"].lower()
    assert second.json()["skill"].lower() != draft["skill"].lower()


def test_save_is_per_user_job_skill_and_replace_needs_confirmation(client):
    _user, job, gaps = _user_and_job(client, "Save Student")
    selected = _actionable(gaps)
    first_skill = selected[0]["skill"]
    second_skill = selected[1]["skill"]

    draft_a = _generate(client, job, first_skill).json()
    saved_a = client.post(
        f"/api/jobs/{job['id']}/roadmap/save",
        json={"skillName": first_skill, "draft": draft_a},
    )
    assert saved_a.status_code == 201, saved_a.text

    draft_b = _generate(client, job, second_skill).json()
    saved_b = client.post(
        f"/api/jobs/{job['id']}/roadmap/save",
        json={"skillName": second_skill, "draft": draft_b},
    )
    assert saved_b.status_code == 201, saved_b.text
    assert saved_a.json()["roadmapId"] != saved_b.json()["roadmapId"]

    stored_a = client.get(
        f"/api/jobs/{job['id']}/roadmap", params={"skill": first_skill}
    )
    assert stored_a.status_code == 200
    assert stored_a.json()["skillName"].lower() == first_skill.lower()
    assert stored_a.json()["estimateSource"] in {"llm_estimate", "template_estimate"}

    conflict = client.post(
        f"/api/jobs/{job['id']}/roadmap/save",
        json={"skillName": first_skill, "draft": draft_a},
    )
    assert conflict.status_code == 409

    replaced = client.post(
        f"/api/jobs/{job['id']}/roadmap/save",
        json={"skillName": first_skill, "draft": draft_a, "replace": True},
    )
    assert replaced.status_code == 201
    # Still exactly one saved roadmap for that skill.
    stored_again = client.get(
        f"/api/jobs/{job['id']}/roadmap", params={"skill": first_skill}
    )
    assert stored_again.json()["id"] == replaced.json()["roadmapId"]


def test_unknown_skill_is_rejected(client):
    _user, job, _gaps = _user_and_job(client, "Unknown Skill Student")
    response = _generate(client, job, "Underwater Basket Weaving")
    assert response.status_code == 404


def test_save_rejects_a_draft_for_another_skill(client):
    _user, job, gaps = _user_and_job(client, "Foreign Skill Student")
    selected = _actionable(gaps)
    draft = _generate(client, job, selected[0]["skill"]).json()
    draft["skill"] = selected[1]["skill"]
    response = client.post(
        f"/api/jobs/{job['id']}/roadmap/save",
        json={"skillName": selected[0]["skill"], "draft": draft},
    )
    assert response.status_code == 422


def _mock_output(skill: str, hours=(3.0, 4.0, 5.0, 2.0)) -> SkillRoadmapOutput:
    phases = []
    for index, phase_hours in enumerate(hours, start=1):
        phases.append(
            SkillRoadmapPhaseOutput(
                title=f"Phase {index}",
                objective="Objective",
                project="Project",
                milestone="Milestone",
                est_hours=phase_hours,
                tasks=[
                    SkillRoadmapTaskOutput(
                        title=f"Topic {index}",
                        topic=f"Topic {index}",
                        exercise="Exercise",
                        milestone="Milestone",
                        advice="Grounded advice.",
                        est_hours=phase_hours,
                    )
                ],
            )
        )
    return SkillRoadmapOutput(skill=skill, overview="Overview.", phases=phases)


def test_llm_hours_are_used_and_labelled(client, monkeypatch):
    _user, job, gaps = _user_and_job(client, "LLM Hours Student")
    skill = _actionable(gaps)[0]["skill"]
    output = _mock_output(skill)

    monkeypatch.setattr(skill_roadmap, "llm_available", lambda: True)
    monkeypatch.setattr(
        skill_roadmap, "run_structured_agent", lambda **kwargs: output
    )
    response = _generate(client, job, skill)
    assert response.status_code == 200, response.text
    draft = response.json()
    assert draft["estimateSource"] == "llm_estimate"
    assert draft["source"] == "llm"
    assert draft["model"]
    assert draft["totalHours"] == 14.0  # 3 + 4 + 5 + 2, summed by Python
    assert all(
        "estimated" in task["estDuration"].lower()
        for phase in draft["phases"]
        for task in phase["tasks"]
    )


def test_invalid_llm_output_falls_back_to_template(client, monkeypatch):
    _user, job, gaps = _user_and_job(client, "Fallback Student")
    skill = _actionable(gaps)[0]["skill"]
    invalid = SkillRoadmapOutput(
        skill=skill,
        overview="Only two phases.",
        phases=[
            SkillRoadmapPhaseOutput(
                title="Phase 1",
                est_hours=1,
                tasks=[SkillRoadmapTaskOutput(title="T", est_hours=1)],
            ),
            SkillRoadmapPhaseOutput(
                title="Phase 2",
                est_hours=1,
                tasks=[SkillRoadmapTaskOutput(title="T", est_hours=1)],
            ),
        ],
    )

    monkeypatch.setattr(skill_roadmap, "llm_available", lambda: True)
    monkeypatch.setattr(
        skill_roadmap, "run_structured_agent", lambda **kwargs: invalid
    )
    response = _generate(client, job, skill)
    assert response.status_code == 200
    draft = response.json()
    assert draft["estimateSource"] == "template_estimate"
    assert draft["source"] == "template"
    assert 3 <= len(draft["phases"]) <= 4
    assert draft["confidence"] in {"Low", "Medium", "High"}
    assert any("template" in warning.lower() for warning in draft["warnings"])
    assert all(
        task["estimateSource"] == "template_estimate"
        for phase in draft["phases"]
        for task in phase["tasks"]
    )


def _fake_links():
    return [
        {
            "title": f"Python resource {index}",
            "url": f"https://example.com/python/{index}",
            "provider": "Example",
            "level": "Beginner",
            "cost": "free",
            "kind": "video" if index == 1 else "article",
            "source": "YouTube" if index == 1 else "Web search",
            "duration": "10 min" if index == 1 else "",
            "lastChecked": "2026-12-03",
            "checked": True,
        }
        for index in range(1, 7)
    ]


def test_roadmap_node_keeps_at_most_five_links_and_no_tier(client, monkeypatch):
    _user, job, gaps = _user_and_job(client, "Link Policy Student")
    skill = _actionable(gaps)[0]["skill"]
    monkeypatch.setattr(skill_roadmap, "find_learning_links", lambda *args, **kwargs: _fake_links())

    draft = _generate(client, job, skill).json()
    tasks = [task for phase in draft["phases"] for task in phase["tasks"]]
    assert tasks
    for task in tasks:
        assert 1 <= len(task["links"]) <= 5
        assert all("tier" not in link for link in task["links"])
        assert all(link["source"] and link["lastChecked"] for link in task["links"])

    saved = client.post(
        f"/api/jobs/{job['id']}/roadmap/save",
        json={"skillName": skill, "draft": draft},
    )
    assert saved.status_code == 201, saved.text

    stored = client.get(f"/api/jobs/{job['id']}/roadmap", params={"skill": skill})
    assert stored.status_code == 200
    stored_tasks = [task for task in stored.json()["tasks"]]
    for task in stored_tasks:
        assert len(task["links"]) <= 5
        assert all("tier" not in link for link in task["links"])
        assert all(link["source"] and link["lastChecked"] for link in task["links"])


def test_llm_cannot_add_a_url_outside_search_results(client, monkeypatch):
    _user, job, gaps = _user_and_job(client, "Invented URL Student")
    skill = _actionable(gaps)[0]["skill"]
    output = _mock_output(skill)
    fake_url = "https://invented.example/not-real"
    for phase in output.phases:
        for task in phase.tasks:
            task.links = [SkillRoadmapLinkCandidate(title="Fake", url=fake_url)]

    monkeypatch.setattr(skill_roadmap, "llm_available", lambda: True)
    monkeypatch.setattr(skill_roadmap, "run_structured_agent", lambda **kwargs: output)
    monkeypatch.setattr(skill_roadmap, "find_learning_links", lambda *args, **kwargs: _fake_links())

    draft = _generate(client, job, skill).json()
    urls = [
        link["url"]
        for phase in draft["phases"]
        for task in phase["tasks"]
        for link in task["links"]
    ]
    assert fake_url not in urls
    assert urls
    assert set(urls) <= {link["url"] for link in _fake_links()}


def test_two_skills_and_missing_hours_retry_once_then_template(client, monkeypatch):
    _user, job, gaps = _user_and_job(client, "Two Skills Student")
    skill = _actionable(gaps)[0]["skill"]
    # Wrong skill (a second skill) and phases without tasks/hours.
    bad = SkillRoadmapOutput(
        skill="Underwater Basket Weaving",
        overview="Two skills mixed together.",
        phases=[
            SkillRoadmapPhaseOutput(
                title=f"Phase {index}",
                objective="Objective",
                project="Project",
                milestone="Milestone",
                est_hours=1,
                tasks=[],
            )
            for index in range(1, 4)
        ],
    )
    calls: list[int] = []

    def fake_agent(**kwargs):
        calls.append(1)
        return bad

    monkeypatch.setattr(skill_roadmap, "llm_available", lambda: True)
    monkeypatch.setattr(skill_roadmap, "run_structured_agent", fake_agent)

    response = _generate(client, job, skill)
    assert response.status_code == 200, response.text
    draft = response.json()
    assert len(calls) == 2  # rejected, one retry, then fallback
    assert draft["source"] == "template"
    assert draft["skill"].lower() == skill.lower()
    assert all(phase["tasks"] for phase in draft["phases"])
    assert all(
        task["estHours"] > 0 for phase in draft["phases"] for task in phase["tasks"]
    )
    assert any("template" in warning.lower() for warning in draft["warnings"])


def test_fake_url_is_removed_before_the_draft_is_returned(client, monkeypatch):
    _user, job, gaps = _user_and_job(client, "Fake URL Check Student")
    skill = _actionable(gaps)[0]["skill"]
    output = _mock_output(skill)
    fake_url = "https://fake.example/not-in-search"
    for phase in output.phases:
        for task in phase.tasks:
            task.links = [SkillRoadmapLinkCandidate(title="Fake", url=fake_url)]

    monkeypatch.setattr(skill_roadmap, "llm_available", lambda: True)
    monkeypatch.setattr(skill_roadmap, "run_structured_agent", lambda **kwargs: output)
    monkeypatch.setattr(skill_roadmap, "find_learning_links", lambda *args, **kwargs: _fake_links())

    draft = _generate(client, job, skill).json()
    urls = [
        link["url"]
        for phase in draft["phases"]
        for task in phase["tasks"]
        for link in task["links"]
    ]
    assert fake_url not in urls
    assert urls
    assert set(urls) <= {link["url"] for link in _fake_links()}


def test_no_verified_resource_shows_note_and_search_phrase(client, monkeypatch):
    _user, job, gaps = _user_and_job(client, "No Resource Student")
    skill = _actionable(gaps)[0]["skill"]
    monkeypatch.setattr(skill_roadmap, "_learning_links", lambda *args, **kwargs: [])

    draft = _generate(client, job, skill).json()
    tasks = [task for phase in draft["phases"] for task in phase["tasks"]]
    assert tasks
    for task in tasks:
        assert task["links"] == []
        assert task["resourceNote"] == "No verified resource found"
        assert task["suggestedSearch"]


def test_invented_demand_percentage_is_rejected(client, monkeypatch):
    _user, job, gaps = _user_and_job(client, "Invented Stats Student")
    skill = _actionable(gaps)[0]["skill"]
    output = _mock_output(skill)
    for phase in output.phases:
        for task in phase.tasks:
            task.advice = "This skill appears in 97% of postings."

    monkeypatch.setattr(skill_roadmap, "llm_available", lambda: True)
    monkeypatch.setattr(
        skill_roadmap, "run_structured_agent", lambda **kwargs: output
    )
    response = _generate(client, job, skill)
    assert response.status_code == 200
    assert response.json()["source"] == "template"
