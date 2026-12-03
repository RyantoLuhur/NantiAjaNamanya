# CareerRadar AI — Backend

FastAPI + Pydantic skeleton for the CareerRadar AI competition MVP. Implements the
backend half of PRD v5.1 §9: SQLite (Postgres-ready) persistence, CORS for the Vite
dev server, and an SSE stream the UI can use to show each agent working.

The pipeline itself is still a scaffold: it emits the real agent stages in the real
order, but the deterministic tools and LLM calls are not wired yet.

## Quickstart

```powershell
cd D:/Job/backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
Copy-Item .env.example .env          # optional; everything has a default
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

- Swagger UI: <http://127.0.0.1:8000/docs>
- Health: <http://127.0.0.1:8000/api/health>
- SQLite file: `backend/careerradar.db` (created on first start)

Tests:

```powershell
cd D:/Job/backend
.\.venv\Scripts\python.exe -m pytest -q
```

Smoke test against a running server:

```powershell
.\.venv\Scripts\python.exe scripts\smoke.py
```

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Liveness + database check |
| POST | `/api/users` | Create a confirmed profile (skills, projects, courses) |
| GET | `/api/users/{user_id}` | Fetch profile with skills/courses |
| PUT | `/api/users/{user_id}/skills` | Replace the confirmed skill list |
| PUT | `/api/users/{user_id}/courses` | Replace the confirmed curriculum rows |
| POST | `/api/runs` | Start an assessment run and get its id |
| GET | `/api/runs/{run_id}` | Run status plus persisted events (reconnect-safe) |
| GET | `/api/runs/{run_id}/events` | SSE stream of agent progress |

### JSON contract

Requests accept **snake_case or camelCase**; responses are camelCase, matching the
React types (`evidenceType`, `courseName`, `runId`, ...). Examples:

```json
POST /api/users
{
  "name": "Aisyah",
  "studyStatus": "studying",
  "currentYear": "Year 3",
  "targetRole": "Junior AI Engineer",
  "skills": [
    { "name": "Python", "level": "Intermediate", "evidenceType": "Project evidence" },
    { "skillName": "SQL", "level": "Beginner", "evidenceType": "CV mention" }
  ],
  "courses": [
    { "courseName": "Principles of Database Systems", "year": "Year 3" },
    { "courseName": "MLOps & Model Deployment", "year": "Year 4" }
  ]
}
```

Curriculum rows need only a title and year — descriptions and learning outcomes are
optional, because uploads often contain just course names.

### SSE stream

```text
id: 3
event: progress
data: {"seq":3,"runId":"...","agent":"profile_analyst","stage":"curriculum","status":"running","message":"Mapping course titles and years to job requirements.","payload":{"scaffold":true},"at":"2026-12-03T..."}

...
event: done
data: {}
```

- Reconnect with the standard `Last-Event-ID` header; the channel replays only newer events.
- A `: keep-alive` comment is sent every 15 seconds.
- Events are also stored in `run_events`, so `/api/runs/{run_id}` still works after a refresh or restart.

The registry is in-process, so run the API as a single worker for the demo. A Redis
(or Postgres `LISTEN/NOTIFY`) bus is the upgrade path if you scale out.

## Database tables

PRD §11 tables: `users`, `user_skills`, `user_projects`, `courses`, `job_listings`,
`job_requirements`, `job_matches`, `curriculum_mappings`, `skill_gaps`, `roadmaps`,
`roadmap_tasks`, `learning_links`.

Supporting tables for SSE replay and episodic history: `analysis_runs`, `run_events`.

Postgres:

```powershell
# .env
CAREERRADAR_DATABASE_URL=postgresql+psycopg://user:pass@localhost:5432/careerradar
```

Install `psycopg[binary]` and restart; models need no changes. `create_all` is used for
now — swap in Alembic migrations once the schema stabilises.

## Layout

```text
backend/
  app/
    main.py              app factory, CORS, lifespan -> create tables
    core/config.py       pydantic-settings (.env, backend-relative paths)
    core/events.py       in-process RunRegistry + SSE frame formatting
    db/base.py           engine, SessionLocal, get_db, init_db
    db/models.py         every table from PRD §11
    schemas/             Pydantic request/response contracts (camelCase)
    api/routes/          health, users, runs
    services/pipeline.py scaffold stage emitter (replace with orchestrator)
  tests/
  scripts/smoke.py
```

## What the scaffold does not do yet

- No LLM calls, PDF parsing, web search, or scoring tools — `/api/runs` only streams stage events.
- No auth; user ids are opaque strings.
- No Alembic migrations; `create_all` only creates missing tables.
- Roadmap endpoints are not exposed yet (tables exist, ready for the next step).
