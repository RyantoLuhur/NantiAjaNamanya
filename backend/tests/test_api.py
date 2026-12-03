def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["database"] == "up"


def _create_user(client, name="Test Student"):
    payload = {
        "name": name,
        "education": "BEng Computer Science",
        "studyStatus": "studying",
        "currentYear": "Year 3",
        "targetRole": "Junior AI Engineer",
        "skills": [
            {"name": "Python", "level": "Intermediate", "evidenceType": "Project evidence"},
            {"skillName": "SQL", "level": "Beginner", "evidenceType": "CV mention"},
        ],
        "projects": [
            {"name": "Churn model", "technologies": ["Python", "scikit-learn"]}
        ],
        "courses": [
            {"courseName": "Principles of Database Systems", "year": "Year 3"},
            {"courseName": "MLOps & Model Deployment", "year": "Year 4"},
        ],
    }
    response = client.post("/api/users", json=payload)
    assert response.status_code == 201, response.text
    return response.json()


def test_create_user_accepts_frontend_camel_case(client):
    user = _create_user(client)

    assert user["studyStatus"] == "studying"
    assert user["currentYear"] == "Year 3"
    assert len(user["skills"]) == 2
    assert len(user["courses"]) == 2
    assert user["courses"][0]["name"] == "Principles of Database Systems"


def test_cv_only_skill_defaults_to_low_confidence(client):
    user = _create_user(client, name="Confidence Check")
    sql = next(skill for skill in user["skills"] if skill["skillName"] == "SQL")
    python = next(skill for skill in user["skills"] if skill["skillName"] == "Python")

    assert sql["confidence"] == "Low"
    assert python["confidence"] == "Low"


def test_replace_courses_and_fetch_user(client):
    user = _create_user(client, name="Course Editor")
    response = client.put(
        f"/api/users/{user['id']}/courses",
        json={"courses": [{"courseName": "Data Structures", "year": "Year 2"}]},
    )
    assert response.status_code == 200
    assert [course["name"] for course in response.json()] == ["Data Structures"]

    fetched = client.get(f"/api/users/{user['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["courses"][0]["name"] == "Data Structures"


def test_run_streams_agent_stages_and_completes(client):
    user = _create_user(client, name="SSE Student")

    created = client.post("/api/runs", json={"userId": user["id"], "kind": "full_assessment"})
    assert created.status_code == 201, created.text
    run_id = created.json()["id"]

    with client.stream("GET", f"/api/runs/{run_id}/events") as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        body = "".join(response.iter_text())

    assert "event: progress" in body
    assert "event: done" in body
    assert "market_intelligence" in body
    assert "evidence_validator" in body

    detail = client.get(f"/api/runs/{run_id}").json()
    assert detail["status"] == "completed"
    assert len(detail["events"]) >= 8


def test_run_for_unknown_user_returns_404(client):
    response = client.post("/api/runs", json={"userId": "does-not-exist"})
    assert response.status_code == 404
