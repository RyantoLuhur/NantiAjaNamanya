# CareerRadar AI (Plotos) — Software Architecture Documentation

> **Scope:** This document describes the **actual current implementation** of the CareerRadar AI (branded in the UI as **Plotos**) repository as verified from the source tree, schemas, migrations, configuration files, and tests. It does not invent unimplemented services or idealized components.

---

## 1. Project Overview

- **Project Name:** CareerRadar AI (UI brand: **Plotos**; backend app name: `CareerRadar AI API`; frontend package: `careerradar-landing`).
- **Project Purpose:** An evidence-first career intelligence platform that helps students, graduates, and job seekers compare their confirmed skills and academic curriculum against real job postings, inspect skill gaps, generate focused single-skill learning roadmaps, and run sourced 5-dimension career deep dives ("Explore Role").
- **Main Business Objectives:**
  - Keep every score, percentage, and duration deterministically computed in Python while using LLMs for extraction, normalization, relevance filtering, synthesis, and coaching.
  - Enforce privacy and fairness: uploaded PDFs are parsed in memory and not retained on disk by the upload service; protected attributes (`gender`, `age`, `nationality`, etc.) are explicitly stripped before scoring (`backend/app/services/fairness.py`).
  - Control API costs under a configurable RM150 competition budget (`backend/app/services/cost.py`) with caching, smaller extraction models (`gemini-3.1-flash-lite`), and offline/demo fallback modes.
- **Core Functionalities:**
  1. **CV & Curriculum Upload + Parsing** (`POST /api/uploads/cv`, `POST /api/uploads/curriculum`) using Gemini PDF parsing or local `pypdf` fallback.
  2. **Human-in-the-Loop Profile Confirmation** (`/confirm`, `POST /api/users/{id}/confirm`) before running assessments.
  3. **Multi-Agent Career Assessment Pipeline** (`POST /api/runs`, LangGraph state machine + SSE live progress stream) covering profile normalization, live job discovery (Tavily), curriculum coverage mapping, validation with targeted retry, and coaching.
  4. **Ranked Jobs & Skill Gap Analysis** (`/jobs`, `/gaps`, `GET /api/runs/{run_id}/jobs`, `GET /api/jobs/{job_id}/gaps`).
  5. **Single-Skill Learning Roadmap** (`/roadmap`, `POST /api/jobs/{job_id}/roadmap`, `POST /api/jobs/{job_id}/roadmap/save`, `PATCH /api/roadmaps/{id}/tasks/{task_id}`, `POST .../find-more`) with deterministic validation and Tavily learning-link retrieval.
  6. **Career Deep Dive ("Explore Role")** (`/explore`, `/explore?demo=true`, `POST /api/explore`, `GET /api/explore/{id}/events`, `GET /api/explore/{id}`) researching 5 dimensions (`D1`–`D5`) with grounded citations, plus an offline demo snapshot (`Intellectual Property Lawyer`, Beijing, China).
- **Target Users:** University students (undergraduates with optional curriculum PDFs), recent graduates, and career explorers worldwide.
- **Technology Stack Summary:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 frontend; Python 3.12 + FastAPI + SQLAlchemy 2 + Alembic + LangGraph + LangChain + Google GenAI / OpenAI + Tavily backend; SQLite (default) or PostgreSQL database.
- **High-Level Architectural Pattern:** Modular monolith backend (layered FastAPI routes → services → SQLAlchemy ORM + LangGraph workflow engine) serving a client-side routed React SPA over REST JSON and Server-Sent Events (SSE).
- **Current Implementation Status:**
  - **Implemented:** Full 5-step assessment workflow (both live and offline demo modes), anonymous Bearer token authentication & unified ownership enforcement (including `X-Explore-Token` capability tokens for `/api/explore/*`), sliding-window per-IP rate limiting on public upload/explore endpoints, LangGraph 8-node assessment graph with SSE streaming and DB replay, bounded-concurrent 5-dimension F14 Career Deep Dive (`Explore`) pipeline + UI + offline demo snapshot (`frontend/src/data/exploreDemo.ts`), single-skill roadmap generation/persistence/validation, Alembic migrations, DB-persisted RM150 cost counters, and fairness guardrails.
  - **Partially Implemented / MVP Constraints:** Single-process in-memory SSE registry (`RunRegistry`), in-process `InMemorySaver` LangGraph checkpointer, in-process rate limiter, and single-instance deployment requirement; `ExplorePage` bridge actions in live mode route to `/upload?live=true` without yet pre-populating the explored role into intake state.
  - **Planned / Not Implemented:** Multi-instance horizontal scaling (Redis/pub-sub SSE or distributed task queue), employer accounts/recruiter messaging, automated application submission, and payment/billing.

---

## 2. Technology Stack

| Category | Technology | Version | Purpose | Where Used |
|---|---|---|---|---|
| **Frontend Language** | TypeScript | `^5.7.2` | Static typing for React SPA | `frontend/src/**/*.ts(x)` |
| **Frontend Framework** | React / React DOM | `^19.0.0` | Component-based SPA UI | `frontend/src/` |
| **Frontend Build Tool** | Vite (`@vitejs/plugin-react`) | `^6.2.0` / `^4.3.4` | Dev server, `/api` proxy, production bundling | `frontend/vite.config.ts`, `frontend/package.json` |
| **CSS Framework** | Tailwind CSS (`@tailwindcss/vite`) | `^4.1.0` | Utility-first styling + CSS custom properties | `frontend/src/index.css`, `frontend/src/pages/` |
| **Backend Language** | Python | `3.12.8` (Render manifest) | Backend runtime | `backend/`, `render.yaml` |
| **Backend Framework** | FastAPI | `>=0.115,<1.0` | REST API, dependency injection, SSE streaming | `backend/app/main.py`, `backend/app/api/` |
| **ASGI Server** | Uvicorn (`uvicorn[standard]`) | `>=0.30,<1.0` | Production & dev ASGI server | `render.yaml`, `backend/` |
| **Data Validation / Config** | Pydantic / `pydantic-settings` | `>=2.8,<3.0` / `>=2.4,<3.0` | Request/response schemas & `CAREERRADAR_*` env config | `backend/app/schemas/`, `backend/app/core/config.py` |
| **ORM** | SQLAlchemy | `>=2.0,<3.0` | Relational models, sessions, queries | `backend/app/db/base.py`, `backend/app/db/models.py` |
| **Database Migrations** | Alembic | `>=1.14,<2.0` | Versioned schema migrations | `backend/alembic.ini`, `backend/migrations/` |
| **Database (Default)** | SQLite (WAL mode) | Built-in Python `sqlite3` | Local dev & Render Free demo DB (`/tmp/careerradar.db`) | `backend/app/db/base.py`, `render.yaml` |
| **Database (Optional)** | PostgreSQL (`psycopg[binary]`) | `>=3.2,<4.0` | Production persistent DB via `CAREERRADAR_DATABASE_URL` | `backend/requirements.txt`, `DEPLOYMENT.md` |
| **AI Agent Orchestration** | LangGraph | `>=1.0,<2.0` | Deterministic `StateGraph` assessment workflow & `InMemorySaver` | `backend/app/agents/graph.py`, `backend/app/agents/memory.py` |
| **LLM Framework** | LangChain (`langchain`) | `>=1.0,<2.0` | Chat model abstraction, tool binding, structured output | `backend/app/agents/llm.py`, `backend/app/agents/tools.py` |
| **LLM Providers** | `google-genai`, `langchain-google-genai`, `langchain-openai` | `>=1.0`, `>=4.0`, `>=1.0` | Gemini (`gemini-3.8-flash`, `gemini-3.1-flash-lite`) & OpenAI | `backend/app/agents/llm.py`, `backend/app/services/gemini_pdf.py`, `llm_*.py` |
| **PDF Parsing** | `pypdf` + `python-multipart` | `>=5.0,<6.0` / `>=0.0.9` | Local PDF text extraction & multipart file uploads | `backend/app/services/pdf.py`, `backend/app/api/routes/uploads.py` |
| **HTTP Client / Data** | `httpx`, `pandas` | `>=0.27` / `>=2.0,<3.0` | Async/sync external API requests & data handling | `backend/app/services/search.py`, `explore.py`, `links.py` |
| **External Search APIs** | Tavily Search & Extract (primary); optional YouTube Data API & Google CSE | REST HTTP | Live job search, Explore web research/extract, roadmap links | `backend/app/services/search.py`, `explore.py`, `links.py` |
| **Authentication** | SHA-256 hashed Bearer tokens (`secrets.token_urlsafe(32)`) | Built-in Python `hashlib`/`secrets` | Anonymous per-user capability tokens & ownership checks | `backend/app/core/auth.py`, `backend/app/main.py` |
| **Caching** | File-backed JSON runtime cache + DB `skill_aliases` table | Custom | 360-min job search cache, 720-min link cache, 7-day Explore cache | `backend/app/services/search.py`, `explore.py`, `links.py`, `models.py` |
| **Backend Testing** | `pytest` | `>=8.0` | Unit & FastAPI `TestClient` integration tests | `backend/requirements-dev.txt`, `backend/tests/` |
| **Frontend E2E Testing** | Playwright (`@playwright/test`) | `^1.65.2` | Browser E2E testing configuration | `frontend/playwright.config.ts`, `frontend/e2e/` |
| **Deployment Platforms** | Vercel (frontend) & Render Free (backend) | Config-based | Static SPA hosting + Python web service | `vercel.json`, `render.yaml`, `DEPLOYMENT.md` |

---

## 3. System Architecture

CareerRadar AI follows a **client-server modular monolith** architecture with two distinct asynchronous pipelines:
1. **Assessment Pipeline:** A fixed 8-node LangGraph `StateGraph` executed on a worker thread and bridged to the FastAPI asyncio event loop for real-time SSE streaming (`/api/runs/{run_id}/events`).
2. **Explore Role Pipeline:** An async 5-dimension (`D1`–`D5`) career research pipeline (`backend/app/agents/explore_graph.py`) streaming dimension progress over SSE (`/api/explore/{explore_id}/events`) and persisting validated, citation-grounded facts.

```mermaid
flowchart LR
    User["Browser / Student User"] --> FE["React 19 + Vite SPA (frontend/)"]

    subgraph Frontend["Frontend (Vercel / Vite)"]
        FE --> API_Client["api/client.ts (REST + fetch SSE)"]
        FE --> Demo_Data["Offline Demo Snapshots (ExplorePage DEMO_PROFILE, types/assessment.ts)"]
    end

    API_Client -->|"HTTPS JSON + Bearer Token + SSE"| API["FastAPI App (backend/app/main.py)"]

    subgraph Backend["Backend Modular Monolith (Render Free / Uvicorn)"]
        API --> AuthMW["enforce_user_ownership Middleware + CORS"]
        AuthMW --> Routes["API Routers (health, uploads, users, runs, jobs, roadmaps, explore)"]
        Routes --> Services["Domain Services (assessment, match, coverage, search, skill_roadmap, explore, cost, fairness)"]
        Routes --> SSEBus["In-Process RunRegistry (core/events.py)"]
        Services --> LG["LangGraph Assessment Graph (agents/graph.py)"]
        Services --> ExpPipe["Explore Research Pipeline (agents/explore_graph.py)"]
        LG --> DetTools["Deterministic Python Tools (tools/deterministic.py)"]
        LG --> LLM["LLM Wrapper (agents/llm.py)"]
        ExpPipe --> LLM
        Services --> ORM["SQLAlchemy 2.0 ORM (db/models.py)"]
    end

    ORM --> DB[("SQLite WAL / PostgreSQL")]
    Services --> Cache[("Runtime JSON Cache (.runtime / /tmp)")]
    LLM --> GenAI["Google Gemini / OpenAI API"]
    Services --> Tavily["Tavily Search & Extract API"]
    Services -.->|"Optional"| YT_CSE["YouTube / Google CSE API"]
```

---

## 4. Project Directory Structure

Generated artifacts (`node_modules`, `.git`, `frontend/dist`, `__pycache__`, `.venv`, `.pytest_cache`) are omitted.

```text
.
├── render.yaml                         # Render Free deployment manifest for FastAPI backend
├── vercel.json                         # Vercel routing/services config (frontend + /api rewrite)
├── DEPLOYMENT.md                       # Vercel + Render deployment instructions
├── PRD.md                              # Product Requirements Document
├── backend/
│   ├── alembic.ini                     # Alembic migration runner configuration
│   ├── requirements.txt                # Production Python dependencies
│   ├── requirements-dev.txt            # Development/test dependencies (pytest)
│   ├── .env.example                    # Documented CAREERRADAR_* environment variables
│   ├── migrations/
│   │   ├── env.py                      # Alembic runtime environment bound to SQLAlchemy Base
│   │   └── versions/                   # 4 linear Alembic migrations (baseline → phases → llm → explore)
│   ├── scripts/                        # Smoke test & DB inspection scripts (smoke.py, smoke_flow.py, db_tables.py)
│   ├── tests/                          # 11 pytest suites (API, auth, cost, events, graph, links, search, roadmaps, tools, validator)
│   └── app/
│       ├── main.py                     # FastAPI entry point, lifespan startup, CORS, auth/ownership middleware
│       ├── core/
│       │   ├── config.py               # Pydantic BaseSettings (CAREERRADAR_* env vars)
│       │   ├── auth.py                 # SHA-256 Bearer/Explore token creation, resolution, ownership checks
│       │   ├── rate_limit.py           # Per-IP sliding-window rate limiter for public upload/explore endpoints
│       │   └── events.py               # In-process RunRegistry & RunChannel SSE fanout bus
│       ├── db/
│       │   ├── base.py                 # SQLAlchemy engine, SQLite WAL pragmas, SessionLocal, additive init_db()
│       │   └── models.py               # 16 ORM models (users, skills, jobs, runs, roadmaps, memory, explore, aliases)
│       ├── api/
│       │   ├── router.py               # Aggregates all 7 route modules under /api
│       │   └── routes/                 # health.py, uploads.py, users.py, runs.py, jobs.py, roadmaps.py, explore.py
│       ├── schemas/                    # Pydantic CamelModel DTOs (common, jobs, roadmaps, runs, uploads, users)
│       ├── agents/
│       │   ├── graph.py                # Compiled 8-node LangGraph StateGraph
│       │   ├── nodes.py                # Node implementations, deterministic validator rules, conditional routers
│       │   ├── state.py                # AgentState TypedDict
│       │   ├── llm.py                  # ChatGoogleGenerativeAI / ChatOpenAI factory + bounded tool loop
│       │   ├── memory.py               # InMemorySaver checkpointer + DB long-term/episodic memory helpers
│       │   ├── prompts.py              # System/user prompt templates for agents
│       │   ├── schemas.py              # Structured output Pydantic schemas for LLM responses
│       │   ├── tools.py                # LangChain BaseTool wrappers around deterministic Python calculations
│       │   ├── explore_graph.py        # Async F14 Career Deep Dive research pipeline (D1–D5)
│       │   └── explore_state.py        # Typed state definitions for Explore runs
│       ├── tools/
│       │   └── deterministic.py        # Pure Python math/scoring/demand/coverage calculations
│       ├── services/                   # Domain logic (assessment, match, coverage, search, links, roadmap,
│       │                               # skill_roadmap, roadmap_validation, explore, pdf, gemini_pdf,
│       │                               # llm_requirements, llm_coverage, llm_query_planner, llm_relevance,
│       │                               # pipeline, run_start, cost, fairness, skills)
│       └── data/
│           └── demo_postings.json      # Static offline fixture postings (disabled by default in live mode)
└── frontend/
    ├── package.json                    # React 19, Vite 6, Tailwind v4, Playwright
    ├── vite.config.ts                  # Vite plugins + local /api → 127.0.0.1:8000 proxy
    ├── playwright.config.ts            # Playwright E2E configuration (testDir: ./e2e)
    ├── index.html                      # SPA HTML entry shell
    └── src/
        ├── main.tsx                    # React DOM root mount
        ├── App.tsx                     # Client-side URL router, lifted workspace state, live/demo orchestration
        ├── index.css                   # Tailwind v4 import + dark theme CSS tokens
        ├── api/client.ts               # fetch() wrapper with Bearer token, error parsing, & SSE stream client
        ├── types/assessment.ts         # Shared TypeScript interfaces + static demo seed data + client match math
        ├── data/                       # Landing & Explore demo data (plotosPreview.ts, previewData.ts, exploreDemo.ts)
        ├── utils/pdfInspect.ts         # Client-side PDF inspection helper
        ├── components/                 # Shared UI (ExploreHeader, WorkspaceStepper, PdfDropzone, InteractiveGlobe, etc.)
        └── pages/                      # LandingPage, IntakePage, ConfirmPage, RankedJobsPage, GapsPage,
                                        # RoadmapPage, ExplorePage, ConnectedFlow
```

---

## 5. Frontend Architecture

- **Entry Point:** `frontend/src/main.tsx` mounts `<App />` from `frontend/src/App.tsx`.
- **Routing Architecture:** Custom History API router in `App.tsx` (`readRouteFromUrl()`, `window.history.pushState`, `popstate`, wrapped with `document.startViewTransition` when supported). No external router library is used.
  - `/` → `LandingPage`
  - `/explore` and `/explore?demo=true` → `ExplorePage` (live Career Deep Dive or saved offline `Intellectual Property Lawyer` demo)
  - `/upload?live=true` or `/live` → `IntakePage` (live backend mode)
  - `/upload?demo=true` → `IntakePage` (offline demo mode)
  - `/confirm` → `ConfirmPage` (Step 2: edit/confirm parsed skills, education, projects, experience, courses)
  - `/jobs` → `RankedJobsPage` (Step 3: ranked job postings & market snapshot)
  - `/gaps` → `GapsPage` (Step 4: skill gaps & curriculum coverage for selected job)
  - `/roadmap?jobId=...&skill=...` → `RoadmapPage` (Step 5: single-skill roadmap draft/saved phases & task progress)
- **State Management:** React `useState` / `useEffect` lifted in `App.tsx` and persisted best-effort to `sessionStorage` under `careerradar:liveAssessment` (schema `version: 3`), `careerradar:liveMode`, `careerradar:demo`, and `careerradar:accessToken`.
- **API & SSE Communication (`frontend/src/api/client.ts`):**
  - `api<T>(path, init)` prefixes requests with `${VITE_API_URL}/api`, automatically attaches `Authorization: Bearer <token>` from `sessionStorage`, sets `Content-Type: application/json` (skipping for `FormData`), parses FastAPI validation errors (`detail` string or array), and throws typed `ApiError`.
  - `uploadPdf<T>(path, file)` sends multipart `FormData` to `/api/uploads/*`.
  - `streamSse(path, onProgress, onDone, onError, extraHeaders)` uses `fetch()` + `ReadableStream` (instead of native `EventSource`) specifically so it can attach `Authorization: Bearer`, `X-Explore-Token`, and `Last-Event-ID` headers, with exponential backoff reconnection (300ms → 5000ms).

```mermaid
flowchart TD
    Main["main.tsx"] --> App["App.tsx (History Router + Session State)"]
    App --> Landing["LandingPage.tsx"]
    App --> Explore["ExplorePage.tsx (Live + Demo Snapshot)"]
    App --> Intake["IntakePage.tsx (Step 1: CV/Curriculum PDF)"]
    App --> Confirm["ConfirmPage.tsx (Step 2: Profile Review)"]
    App --> Jobs["RankedJobsPage.tsx (Step 3: Ranked Matches)"]
    App --> Gaps["GapsPage.tsx (Step 4: Skill Gaps & Coverage)"]
    App --> Roadmap["RoadmapPage.tsx (Step 5: Single-Skill Plan)"]

    Explore --> ExploreHeader["ExploreHeader.tsx"]
    Intake --> Dropzone["PdfDropzone.tsx"]
    Confirm --> Stepper["WorkspaceStepper.tsx"]
    Jobs --> Stepper
    Gaps --> Stepper
    Roadmap --> Stepper
    App --> Client["api/client.ts (REST + fetch SSE)"]
```

---

## 6. Backend Architecture

- **Entry Point & Initialization (`backend/app/main.py`):**
  - `create_app()` loads `Settings` via `get_settings()`, configures standard logging (`logging.basicConfig`), registers `CORSMiddleware`, registers the `enforce_user_ownership` HTTP middleware, mounts `api_router` under `/api`, and defines `GET /`.
  - `lifespan()` runs on startup: calls `init_db()` (creates missing tables via `Base.metadata.create_all` and applies additive columns/indexes via `_ensure_columns()`), marks any leftover `queued`/`running` `AnalysisRun` and `ExploreRun` rows as `failed`, and restores persisted cumulative API cost counters via `cost.load_persisted()`.
- **Layering:**
  1. **Routes (`backend/app/api/routes/`):** Thin FastAPI handlers validating Pydantic schemas and delegating to services. CPU/blocking PDF parsing (`parse_*_with_gemini`, `extract_pdf_text`) in `uploads.py` and input normalization (`normalise_input`) in `explore.py` run off the event loop via `run_in_threadpool` / `asyncio.to_thread`. Public upload and explore start routes are protected by `core/rate_limit.py`.
  2. **Services (`backend/app/services/`):** Core business logic (`assessment.py`, `match.py`, `coverage.py`, `search.py`, `skill_roadmap.py`, `explore.py`, `cost.py`, `fairness.py`).
  3. **Agents & Tools (`backend/app/agents/`, `backend/app/tools/`):** LangGraph orchestration, LLM wrappers, memory persistence, and deterministic Python calculation tools.
  4. **Data Access (`backend/app/db/`):** Direct SQLAlchemy 2.0 `SessionLocal` usage (no separate repository abstraction layer).
- **Background Tasks & Concurrency:**
  - `start_run()` (`backend/app/services/run_start.py`) validates profile confirmation, enforces one active `(user_id, kind)` run using both an upfront query and a partial unique DB index (`uq_active_run_user_kind`, catching `IntegrityError`), creates a `RunChannel` in `registry`, and spawns `asyncio.create_task(run_assessment_pipeline(run.id))` stored in `_RUN_TASKS` to prevent garbage collection.
  - `run_assessment_pipeline()` (`backend/app/services/pipeline.py`) limits concurrent runs via an `asyncio.Semaphore(settings.max_concurrent_runs)` (default `2`), runs `graph.stream(..., stream_mode="custom")` inside a worker thread (`asyncio.to_thread`), bridges chunks onto the asyncio event loop via `loop.call_soon_threadsafe`, publishes to `RunChannel`, persists each chunk to `run_events`, and clears the LangGraph checkpointer thread on completion.
- **Request Lifecycle:**
  `HTTP Request` → `CORSMiddleware` → `enforce_user_ownership` (Bearer token SHA-256 lookup + resource ownership check when `requires_auth` is true) → FastAPI Route + Pydantic validation → Service / DB Session → JSON or `StreamingResponse(text/event-stream)`.

```mermaid
flowchart TB
    Req["Incoming HTTP / SSE Request"] --> CORS["CORSMiddleware"]
    CORS --> Auth["enforce_user_ownership Middleware"]
    Auth --> Router["api_router (/api)"]
    Router --> SyncRoutes["Sync/Async REST Routes (users, uploads, jobs, roadmaps, health)"]
    Router --> RunRoutes["Async Run Routes (runs, explore)"]
    SyncRoutes --> Services["Domain Services + SQLAlchemy SessionLocal"]
    RunRoutes --> StartRun["run_start.start_run() + asyncio.create_task"]
    StartRun --> Pipeline["pipeline.py (Semaphore + Worker Thread)"]
    Pipeline --> Graph["LangGraph compiled_graph()"]
    Pipeline --> Bus["core/events.py RunRegistry (SSE Fanout)"]
    Services --> DB[("SQLite / PostgreSQL")]
    Graph --> DB
```

---

## 7. API Documentation

All endpoints are mounted under `/api` (except `GET /`). Request/response JSON keys use `camelCase` via `CamelModel` (`backend/app/schemas/common.py`). Error responses follow FastAPI conventions (`{"detail": "..."}` or validation error arrays).

| Method | Endpoint | Purpose | Request Body / Parameters | Response | Authentication |
|---|---|---|---|---|---|
| `GET` | `/` | Root API metadata | None | `{name, version, docs, health}` | Public |
| `GET` | `/api/health` | Service health & provider status | None | Health status, DB/LLM/search readiness | Public |
| `GET` | `/api/cost` | Process-wide API call & RM150 budget status | None | `CostCounters` + USD/MYR spend snapshot | Bearer (when auth enabled) |
| `GET` | `/api/compliance` | Privacy, retention & fairness disclosures | None | Compliance metadata dict | Bearer (when auth enabled) |
| `POST` | `/api/uploads/cv` | Parse CV PDF in memory (not stored on disk) | `multipart/form-data` (`file`, max 5 MB) | `CvParseResult` | Public |
| `POST` | `/api/uploads/curriculum` | Parse university curriculum PDF in memory | `multipart/form-data` (`file`, max 5 MB) | `CurriculumParseResult` | Public |
| `POST` | `/api/users` | Create anonymous user session & issue token | `UserCreate` | `UserSessionRead` (includes `accessToken`) | Public |
| `GET` | `/api/users/{user_id}` | Fetch user profile, skills, projects, courses | Path: `user_id` | `UserRead` | Bearer + owns user |
| `PATCH` | `/api/users/{user_id}` | Update user profile fields | Path: `user_id`; Body: `UserUpdate` | `UserRead` | Bearer + owns user |
| `POST` | `/api/users/{user_id}/confirm` | Confirm extracted profile/curriculum | Path: `user_id`; Body: `ConfirmRequest` | `ConfirmedRead` | Bearer + owns user |
| `PUT` | `/api/users/{user_id}/projects` | Replace user project list | Path: `user_id`; Body: `list[ProjectIn]` | `list[ProjectRead]` | Bearer + owns user |
| `PUT` | `/api/users/{user_id}/skills` | Replace user skill list | Path: `user_id`; Body: `list[SkillIn]` | `list[SkillRead]` | Bearer + owns user |
| `PUT` | `/api/users/{user_id}/courses` | Replace user curriculum courses | Path: `user_id`; Body: `list[CourseIn]` | `list[CourseRead]` | Bearer + owns user |
| `POST` | `/api/users/{user_id}/target-role` | Update target role and optionally queue run | Path: `user_id`; Body: `TargetRoleRequest` | `RunRead \| None` | Bearer + owns user |
| `POST` | `/api/users/{user_id}/reassess` | Queue a reassessment run | Path: `user_id` | `RunRead` | Bearer + owns user |
| `POST` | `/api/users/{user_id}/target-job` | Persist selected target job for user | Path: `user_id`; Body: `TargetJobRequest` | `204 No Content` | Bearer + owns user |
| `DELETE` | `/api/users/{user_id}/cv` | Delete CV-derived data (keeps extracted courses) | Path: `user_id` | `CvDeletionResult` | Bearer + owns user |
| `POST` | `/api/runs` | Queue a new assessment run (deduped if active) | Body: `RunCreate` | `RunRead` (`201`) | Bearer |
| `GET` | `/api/runs/{run_id}` | Get run status, result summary, and errors | Path: `run_id` | `RunDetail` | Bearer + owns run |
| `GET` | `/api/runs/{run_id}/events` | Stream live/replayed SSE progress events | Path: `run_id`; Header: `Last-Event-ID` | `text/event-stream` | Bearer + owns run |
| `GET` | `/api/runs/{run_id}/jobs` | Get ranked job matches for a run | Path: `run_id` | `JobListResponse` | Bearer + owns run |
| `GET` | `/api/jobs` | Get ranked job matches by query param | Query: `runId` | `JobListResponse` | Bearer + owns `runId` |
| `GET` | `/api/jobs/{job_id}` | Get job posting detail & requirements | Path: `job_id` | `JobDetail` | Bearer + owns job |
| `GET` | `/api/jobs/{job_id}/gaps` | Get skill gaps & curriculum coverage for job | Path: `job_id` | `GapsResponse` | Bearer + owns job |
| `POST` | `/api/jobs/{job_id}/roadmap` | Generate single-skill roadmap draft (sync) | Path: `job_id`; Body: `SkillRoadmapGenerate` | `SkillRoadmapDraft` | Bearer + owns job |
| `GET` | `/api/jobs/{job_id}/roadmap` | Retrieve saved roadmap for `(job_id, skill)` | Path: `job_id`; Query: `skill` | `RoadmapRead \| None` | Bearer + owns job |
| `POST` | `/api/jobs/{job_id}/roadmap/save` | Save a validated roadmap draft to DB | Path: `job_id`; Body: `SkillRoadmapSave` | `RoadmapCreated` (`201`) | Bearer + owns job |
| `GET` | `/api/roadmaps/{roadmap_id}` | Fetch saved roadmap with tasks & links | Path: `roadmap_id` | `RoadmapRead` | Bearer + owns roadmap |
| `PATCH` | `/api/roadmaps/{roadmap_id}/tasks/{task_id}` | Update task status, note, or evidence link | Path: `roadmap_id`, `task_id`; Body: `TaskUpdate` | `TaskUpdateResponse` | Bearer + owns roadmap |
| `POST` | `/api/roadmaps/{roadmap_id}/tasks/{task_id}/find-more` | Fetch additional Tavily learning links for task | Path: `roadmap_id`, `task_id` | `FindMoreResponse` | Bearer + owns roadmap |
| `POST` | `/api/explore` | Start F14 Career Deep Dive or request clarification | Body: `ExploreInputSchema` | `ExploreStartSchema` (includes `runToken`) `\| ExploreClarificationSchema` | Public (rate-limited; optional Bearer binds `user_id`) |
| `GET` | `/api/explore/{explore_id}/events` | Stream SSE dimension progress for Explore run | Path: `explore_id`; Header: `Last-Event-ID`, `X-Explore-Token` | `text/event-stream` | `X-Explore-Token` or owning Bearer |
| `GET` | `/api/explore/{explore_id}` | Get completed 5-dimension Explore profile | Path: `explore_id`; Header: `X-Explore-Token` | `ExploreProfileSchema` | `X-Explore-Token` or owning Bearer |

---

## 8. Database Architecture

- **Technology:** SQLAlchemy 2.0 declarative ORM (`backend/app/db/models.py`) supporting **SQLite** (default; configured with `PRAGMA busy_timeout=30000`, `PRAGMA journal_mode=WAL`, `check_same_thread=False`) and **PostgreSQL** (`psycopg[binary]`) via `CAREERRADAR_DATABASE_URL`.
- **Connection Management:** Module-level `engine` with `pool_pre_ping=True` and `SessionLocal(autoflush=False, autocommit=False, expire_on_commit=False)`. Request handlers use `Depends(get_db)` or direct `with SessionLocal() as db:` context managers.
- **Migrations:** Linear Alembic chain (`backend/migrations/versions/`):
  1. `c27fb0691884_baseline_schema.py` (baseline tables)
  2. `58ac20a2e723_persist_roadmap_phases.py` (roadmap `phase_data` & unique indexes)
  3. `a1b2c3d4e5f6_generalise_llm_fields.py` (`job_requirements` LLM fields & `skill_aliases`)
  4. `f14explore001_add_explore_tables_for_career_deep_dive.py` (`explore_runs`, `explore_facts`, `explore_summaries`)
  - On startup, `init_db()` also runs `Base.metadata.create_all` and `_ensure_columns()` for additive schema compatibility on existing SQLite files.
- **Key Uniqueness & Partial Indexes:**
  - `users.auth_token_hash` (unique)
  - `user_skills(user_id, skill_name)` (unique)
  - `analysis_runs(user_id, kind)` partial unique index `uq_active_run_user_kind` where `status IN ('queued', 'running')`
  - `run_events(run_id, seq)` (unique)
  - `roadmaps(user_id, job_id, skill_name)` partial unique index `uq_saved_roadmap_user_job_skill` where `saved = 1` / `saved IS TRUE`
  - `skill_aliases(term, prompt_version, model)` (unique)
  - `explore_summaries(run_id, dimension)` (unique)

```mermaid
erDiagram
    users ||--o{ user_skills : has
    users ||--o{ user_projects : has
    users ||--o{ courses : has
    users ||--o{ analysis_runs : owns
    users ||--o{ job_matches : has
    users ||--o{ skill_gaps : has
    users ||--o{ roadmaps : owns
    users ||--o{ agent_memory : stores
    users ||--o{ explore_runs : initiates

    user_projects ||--o{ user_skills : links
    analysis_runs ||--o{ run_events : emits
    analysis_runs ||--o{ job_listings : discovers
    analysis_runs ||--o{ agent_memory : records

    job_listings ||--o{ job_requirements : requires
    job_listings ||--o{ job_matches : matched_in
    job_listings ||--o{ skill_gaps : drives
    job_listings ||--o{ roadmaps : targets

    courses ||--o{ curriculum_mappings : maps
    job_requirements ||--o{ curriculum_mappings : mapped_by

    roadmaps ||--o{ roadmap_tasks : contains
    skill_gaps ||--o{ roadmap_tasks : addressed_by
    roadmap_tasks ||--o{ learning_links : links

    explore_runs ||--o{ explore_facts : collects
    explore_runs ||--o{ explore_summaries : synthesizes
```

*(Standalone cache table: `skill_aliases` stores cached LLM term-to-canonical-skill normalizations.)*

---

## 9. AI / Machine Learning Architecture

CareerRadar AI strictly separates **deterministic Python computation** from **LLM-powered reasoning/extraction**:

- **Traditional / Deterministic Logic (No LLM):**
  - Match score calculation, demand frequency percentages, gap classification, priority ranking (`backend/app/tools/deterministic.py`, `backend/app/services/match.py`).
  - Fairness filtering (`backend/app/services/fairness.py`) stripping 14 protected demographic attributes.
  - Roadmap structural validation & deterministic template fallback (`backend/app/services/roadmap_validation.py`, `backend/app/services/skill_roadmap.py`).
  - Explore fact grounding validation (`V1`–`V4`, `V10`: quote presence, URL membership in Tavily results) (`backend/app/services/explore.py`).
- **AI / LLM Components:**
  - **Providers & Models (`backend/app/core/config.py`, `backend/app/agents/llm.py`):**
    - `CAREERRADAR_LLM_PROVIDER`: `"none"` (default offline deterministic mode), `"google_genai"` (Gemini), or `"openai"`.
    - Primary coaching/synthesis model (`CAREERRADAR_LLM_MODEL`): default `gemini-3.8-flash`.
    - Smaller/cheaper extraction model (`CAREERRADAR_EXTRACTION_MODEL`): default `gemini-3.1-flash-lite`.
  - **Model Responsibilities & Invocation Points:**
    - `gemini_pdf.py`: Direct `google.genai.Client` PDF parsing for CV & curriculum uploads.
    - `llm_query_planner.py`: Generates targeted job search queries.
    - `llm_relevance.py`: Filters discovered job pages for relevance to the user's target role.
    - `llm_requirements.py`: Extracts structured `JobRequirement` items from fetched job descriptions (with `skill_aliases` DB caching).
    - `llm_coverage.py`: Evaluates semantic curriculum-to-requirement coverage.
    - `agents/nodes.py` + `agents/llm.py`: LangChain `run_structured_agent()` with bounded tool loops (`llm_max_tool_rounds=3`) and Pydantic structured output for profile normalization, market coaching, curriculum notes, ambiguous validator verdicts, and final coaching.
    - `skill_roadmap.py`: Generates structured single-skill roadmap phases/exercises.
    - `explore.py`: Plans `D1`–`D5` research queries, extracts grounded facts from Tavily results/pages, and synthesizes cited dimension summaries.
- **Embeddings / Vector DB / RAG:** **Not Found / Not Implemented.** Retrieval relies on live Tavily Search/Extract + file-backed JSON caches and SQLite/PostgreSQL relational tables rather than vector embeddings.
- **Fallback, Token & Budget Controls:**
  - Every LLM call checks `llm_available()` (returns `False` if provider is `"none"` or `cost.budget_exceeded()` reaches `CAREERRADAR_BUDGET_RM=150.0`).
  - `run_structured_agent()` catches exceptions and returns `None`, allowing callers to retain deterministic outputs without failing the user request.
  - Token usage (`usage_metadata.input_tokens` / `output_tokens`) is recorded in `cost.record_model()` on every LangChain invocation.

---

## 10. AI Agent Architecture

### 10.1 Assessment Multi-Agent Workflow (`backend/app/agents/graph.py` & `nodes.py`)

- **Framework:** LangGraph `StateGraph(AgentState)` compiled with `InMemorySaver` checkpointer keyed by `thread_id=run_id`.
- **Execution Model:** Deterministic fixed graph (no autonomous supervisor). Each node performs Python service work first, optionally invokes an LLM agent when `llm_available()` is true, and emits SSE progress chunks via `get_stream_writer()`.
- **Nodes:** `plan` → `profile` → `market` → `curriculum` → `validator` → (`retry` once to `market` or `curriculum`, or `coach`) → `finalize`.
- **Validation & Retry Limits:** `_validator_rules()` checks evidence integrity. If blocking issues exist and `retry_count < 1`, `route_after_validator` routes to `retry_node`, which increments `retry_count` (hard cap: **1 retry**) and routes via `route_after_retry` to the specific `responsibleStage` (`market` or `curriculum`).
- **Memory (`backend/app/agents/memory.py`):**
  - Short-term: `InMemorySaver` checkpoint (deleted via `checkpointer.delete_thread(run_id)` after pipeline completion).
  - Long-term & Episodic: Persisted in `agent_memory` table (loaded only when `llm_available()` is true; episodic rows pruned to `episodic_memory_limit=50` per user).

```mermaid
flowchart TD
    START((START)) --> plan["plan_node (Determine full vs reassess mode)"]
    plan --> profile["profile_node (Normalize skills/projects, load memory if LLM active)"]
    profile -->|ok| market["market_node (Tavily search, relevance, requirement extraction, match scoring)"]
    profile -->|fatal error| finalize["finalize_node (Persist summary, record episode, mark completed/failed)"]
    market -->|full_assessment| curriculum["curriculum_node (Map courses to job requirements)"]
    market -->|reassess / no courses| validator["validator_node (Deterministic rules + optional LLM tie-breaker)"]
    market -->|fatal error| finalize
    curriculum -->|ok| validator
    curriculum -->|fatal error| finalize
    validator -->|"decision=retry & retry_count < 1"| retry["retry_node (Increment retry_count, select responsibleStage)"]
    validator -->|"pass / warn"| coach["coach_node (Generate actionable coaching advice)"]
    validator -->|fatal error| finalize
    retry -->|"responsibleStage=market"| market
    retry -->|"responsibleStage=curriculum"| curriculum
    coach --> finalize
    finalize --> END((END))
```

### 10.2 Career Deep Dive Pipeline (`backend/app/agents/explore_graph.py`)

- **Execution Model:** Bounded-concurrent async procedural pipeline (`run_explore_pipeline`) with strong task references held in `_EXPLORE_TASKS` (`routes/explore.py`).
- **Sequence:**
  1. `plan_research`: LLM creates queries for `D1`–`D5` (falls back to `FALLBACK_QUERIES` if unavailable).
  2. Launches `demand_task` concurrently (`compute_demand` for `D3` live skill frequency).
  3. Runs `D1`–`D5` concurrently via `asyncio.gather` bounded by `asyncio.Semaphore(explore_max_concurrency)` (default `3`): `Tavily Search` (7-day cache) → `Tavily Extract` (max 5 URLs) → LLM grounded fact extraction → Python validation (`V1`–`V4`, `V10`) → LLM cited summary synthesis → `_persist_dimension` (serialized with an `asyncio.Lock` on SQLite) + SSE `dimension_done` event.
  4. Awaits `demand_task` and returns combined `skill_demand` + `dimension_facts`.

---

## 11. Data Flow Architecture

### Flow 1: CV/Curriculum Upload → Profile Confirmation → Live Assessment (SSE)

```mermaid
sequenceDiagram
    participant U as User (Browser)
    participant FE as React SPA
    participant API as FastAPI Backend
    participant AI as Gemini / LangGraph
    participant TV as Tavily API
    participant DB as SQLite / Postgres

    U->>FE: Upload CV & Curriculum PDFs
    FE->>API: POST /api/uploads/cv & /curriculum (multipart)
    API->>AI: Parse PDF in memory (threadpool)
    API-->>FE: CvParseResult / CurriculumParseResult (PDF discarded)
    U->>FE: Review & edit skills/courses (/confirm)
    FE->>API: POST /api/users (returns Bearer accessToken)
    FE->>API: POST /api/users/{id}/confirm + POST /api/runs
    API->>DB: Insert AnalysisRun (status=queued)
    API-->>FE: RunRead (runId)
    FE->>API: GET /api/runs/{runId}/events (fetch SSE + Bearer)
    API->>AI: Worker thread runs LangGraph (plan→profile→market→curriculum→validator→coach→finalize)
    AI->>TV: Search & fetch live job postings
    AI->>DB: Persist JobListing, JobRequirement, JobMatch, SkillGap, RunEvent
    API-->>FE: Stream SSE progress frames → event: done
    FE->>API: GET /api/runs/{runId}/jobs & /api/jobs/{jobId}/gaps
    API-->>FE: Ranked jobs & curriculum-mapped gaps
```

### Flow 2: Single-Skill Roadmap Generation & Saving

```mermaid
sequenceDiagram
    participant U as User
    participant FE as RoadmapPage.tsx
    participant API as jobs.py / roadmaps.py
    participant SVC as skill_roadmap.py + links.py
    participant TV as Tavily Search
    participant DB as SQLite / Postgres

    U->>FE: Select skill gap → Open Roadmap
    FE->>API: GET /api/jobs/{jobId}/roadmap?skill=...
    API->>DB: Check saved Roadmap (unique per user+job+skill)
    alt Not saved yet
        FE->>API: POST /api/jobs/{jobId}/roadmap
        SVC->>TV: Search learning links (capped at 5/node, cached 720m)
        SVC->>SVC: Generate LLM draft (or template fallback) + validate
        API-->>FE: SkillRoadmapDraft
        U->>FE: Click Save Roadmap
        FE->>API: POST /api/jobs/{jobId}/roadmap/save
        API->>DB: Persist Roadmap, RoadmapTask, LearningLink
    end
    U->>FE: Mark task complete / Add evidence link
    FE->>API: PATCH /api/roadmaps/{id}/tasks/{taskId}
    API->>DB: Update RoadmapTask
```

### Flow 3: Career Deep Dive (`Explore Role`) — Live vs. Demo

```mermaid
sequenceDiagram
    participant U as User
    participant FE as ExplorePage.tsx
    participant API as explore.py
    participant Pipe as explore_graph.py
    participant TV as Tavily Search + Extract
    participant DB as SQLite / Postgres

    alt Demo Mode (/explore?demo=true or Demo button)
        U->>FE: Open demo snapshot
        FE-->>U: Render local DEMO_PROFILE (IP Lawyer, Beijing) — 0 API calls
    else Live Mode (/explore)
        U->>FE: Submit occupation & location
        FE->>API: POST /api/explore
        API->>DB: Create ExploreRun
        API-->>FE: exploreId (or clarification options)
        FE->>API: GET /api/explore/{exploreId}/events (SSE)
        API->>Pipe: run_explore_pipeline (D1–D5 + D3 skill demand)
        Pipe->>TV: Search (7-day cache) & Extract (≤5 URLs/dim)
        Pipe->>DB: Persist ExploreFact & ExploreSummary per dimension
        API-->>FE: SSE dimension_done events → done
        FE->>API: GET /api/explore/{exploreId}
        API-->>FE: ExploreProfileSchema (5 dimensions + sources)
    end
```

---

## 12. External Integrations

| Service | Purpose | Integration Method | Used By | Dependency |
|---|---|---|---|---|
| **Tavily Search API** | Live job discovery, Explore web research, roadmap learning links | HTTPS `POST https://api.tavily.com/search` (`httpx`) | `services/search.py`, `services/explore.py`, `services/links.py` | Optional (offline fallback/demo available) |
| **Tavily Extract API** | Full-page text extraction for Explore fact grounding (≤5 URLs/dim) | HTTPS `POST https://api.tavily.com/extract` (`httpx`) | `services/explore.py` | Optional |
| **Google Gemini API** | PDF parsing, requirement/coverage extraction, agent coaching, Explore synthesis | `google-genai` SDK & `langchain-google-genai` | `services/gemini_pdf.py`, `agents/llm.py`, `services/llm_*.py`, `services/explore.py` | Optional (deterministic fallback when `llm_provider=none`) |
| **OpenAI API** | Alternative LLM provider for LangChain agents | `langchain-openai` (`ChatOpenAI`) | `agents/llm.py` | Optional |
| **Target Job Sites** | Fetch original posting HTML/text & check `robots.txt` | `httpx` GET with `search_user_agent` & `search_fetch_timeout_seconds` (15s) | `services/search.py` | Optional (governed by `search_respect_robots`) |
| **YouTube Data API / Google CSE** | Optional learning-link search providers (configured in `Settings`) | Config keys (`youtube_api_key`, `google_cse_api_key`, `google_cse_id`) | `core/config.py`, `services/cost.py` (Note: `services/links.py` currently uses Tavily only) | Optional / Unused in `links.py` |

- **Resilience & Failure Handling:**
  - **Timeouts:** `search_fetch_timeout_seconds=15.0`, `link_search_timeout=12.0`, `link_check_timeout=6.0`, frontend SSE timeout `180000ms` (Explore).
  - **Budget & Rate Guard:** `cost.budget_exceeded()` halts external search/LLM calls once estimated spend reaches `CAREERRADAR_BUDGET_RM` (`150.0` MYR).
  - **Graceful Degradation:** `tavily_search`, `tavily_extract`, and `run_structured_agent` catch network/API errors and return empty results or `None` so pipelines degrade to snippets or deterministic templates rather than crashing.

---

## 13. Authentication and Security Architecture

- **Authentication Mechanism (`backend/app/core/auth.py`):** Anonymous per-user capability tokens. `POST /api/users` generates a 256-bit random URL-safe token (`secrets.token_urlsafe(32)`), stores only its SHA-256 hex digest in `users.auth_token_hash`, and returns the plaintext token once in `UserSessionRead`.
- **Authorization Middleware (`backend/app/main.py`):**
  - Active when `settings.requires_auth` is `True` (`CAREERRADAR_AUTH_ENABLED=true`, or automatically when `CAREERRADAR_ENVIRONMENT=production`).
  - Public exemptions: `OPTIONS`, `GET /api/health`, `/api/uploads/*` (rate-limited), `POST /api/users`, and `POST /api/explore` (rate-limited).
  - Protected user/run/job/roadmap routes require `Authorization: Bearer <token>`, resolve `user_id` via `resolve_user_id()`, and enforce resource ownership via `owns_user`, `owns_run`, `owns_job`, and `owns_roadmap` (`401` on missing/invalid token, `403` on cross-user access).
  - Protected Explore read/stream routes (`GET /api/explore/{id}`, `GET /api/explore/{id}/events`) accept either `X-Explore-Token` (`ExploreRun.owner_token_hash`) or an owning `Authorization: Bearer` token via `owns_explore()` (`401` if missing, `403` if not owned).
- **Session & Token Storage:** Frontend stores the Bearer token in browser `sessionStorage` (`careerradar:accessToken`) — cleared when the tab closes; no cookies (`allow_credentials=False` in CORS). Explore capability tokens (`runToken`) are kept in component state and sent via `X-Explore-Token`.
- **CORS:** Explicit allowlist from `CAREERRADAR_CORS_ORIGINS` (default `http://localhost:5173,http://127.0.0.1:5173`), allowing `Authorization`, `Content-Type`, `Last-Event-ID`, and `X-Explore-Token`.
- **Rate Limiting & Budget Persistence:**
  - `backend/app/core/rate_limit.py` enforces an in-process per-IP sliding-window limit (`CAREERRADAR_PUBLIC_RATE_LIMIT_PER_MINUTE=30`) on `/api/uploads/cv`, `/api/uploads/curriculum`, and `POST /api/explore`.
  - `backend/app/services/cost.py` persists cumulative `CostCounters` to `agent_memory` (`memory_type="system_cost"`) and restores them on startup (`cost.load_persisted()`) so the RM150 budget cap survives process restarts when backed by a persistent database.
- **Input Validation & Data Protection:**
  - Strict Pydantic v2 validation on all JSON payloads.
  - PDF uploads capped at `max_upload_bytes` (`5 MB`), parsed in memory without saving the PDF file to disk.
  - `DELETE /api/users/{user_id}/cv` deletes CV-derived data while retaining extracted courses.
  - `fairness.py` prevents protected demographic attributes from entering scoring.
- **Observed Security Considerations:**
  1. **Development Default:** When `CAREERRADAR_ENVIRONMENT=development` and `CAREERRADAR_AUTH_ENABLED` is unset, `requires_auth` evaluates to `False`.
  2. **In-Process Rate Limiter:** `core/rate_limit.py` is process-local (consistent with the single-worker MVP deployment).
  3. **Untracked Local Files:** Local workspace contains untracked personal PDFs (e.g., `Ryanto_Luhur_CV.pdf`) that must remain excluded from version control.

---

## 14. Infrastructure and Deployment Architecture

- **Frontend Hosting (Vercel — `vercel.json`, `DEPLOYMENT.md`):**
  - Builds `frontend/` with Vite (`npm run build` → `tsc -b && vite build`).
  - `vercel.json` defines `frontend` and `careerradar-api` services with rewrites `/api/(.*)` and `/(.*)`; `DEPLOYMENT.md` also documents standalone Vercel frontend pointing `VITE_API_URL` to Render.
- **Backend Hosting (Render Free — `render.yaml`):**
  - `type: web`, `name: careerradar-api`, `runtime: python`, `rootDir: backend`, `plan: free`.
  - `PYTHON_VERSION=3.12.8`, `buildCommand: pip install -r requirements.txt`, `startCommand: uvicorn app.main:app --host 0.0.0.0 --port $PORT`, `healthCheckPath: /api/health`.
  - **Single-instance, single-worker constraint:** Must run 1 instance / 1 worker because SSE `RunRegistry`, LangGraph `InMemorySaver`, `asyncio.Semaphore`, and `CostCounters` are process-local.
- **Database & Runtime Storage on Render Free:**
  - `CAREERRADAR_DATABASE_URL=sqlite:////tmp/careerradar.db` and `CAREERRADAR_RUNTIME_DATA_DIR=/tmp/careerradar-runtime`.
  - **Ephemeral caveat:** Render Free has no persistent disk; `/tmp` resets on sleep/restart/redeploy, and idle instances experience cold starts. External PostgreSQL (`postgresql+psycopg://...`) is supported without code changes.

```mermaid
flowchart LR
    Client["User Browser"] -->|"HTTPS"| Vercel["Vercel (React + Vite Static SPA)"]
    Vercel -->|"HTTPS REST + SSE (VITE_API_URL)"| Render["Render Free Web Service (1x Uvicorn Worker, Python 3.12.8)"]
    Render --> TmpSQLite[("SQLite /tmp/careerradar.db (Ephemeral)")]
    Render -.->|"Optional Override"| ExtPG[("External PostgreSQL")]
    Render --> TmpCache[("Runtime Cache /tmp/careerradar-runtime")]
    Render --> Gemini["Google Gemini API"]
    Render --> Tavily["Tavily Search & Extract API"]
```

---

## 15. Environment Variables and Configuration

Defined in `backend/app/core/config.py` (prefix `CAREERRADAR_`), `backend/.env.example`, `frontend/.env.example`, and `render.yaml`. No secret values are included.

| Variable | Purpose | Required | Used In |
|---|---|---|---|
| `VITE_API_URL` | Backend base origin (no `/api` or trailing slash); empty uses Vite proxy | No (Yes on split deploy) | `frontend/src/api/client.ts` |
| `PYTHON_VERSION` | Render Python runtime version (`3.12.8`) | Render only | `render.yaml` |
| `CAREERRADAR_ENVIRONMENT` | `development` or `production` (enables auth by default in production) | No | `backend/app/core/config.py` |
| `CAREERRADAR_AUTH_ENABLED` | Explicit override (`true`/`false`) for Bearer auth middleware | No | `backend/app/core/config.py` |
| `CAREERRADAR_DATABASE_URL` | SQLAlchemy DB URL (SQLite default or `postgresql+psycopg://...`) | No | `backend/app/db/base.py` |
| `CAREERRADAR_RUNTIME_DATA_DIR` | Directory for JSON search/link/explore caches | No | `backend/app/services/search.py`, `explore.py`, `links.py` |
| `CAREERRADAR_CORS_ORIGINS` | Comma-separated allowed frontend origins | Yes in prod | `backend/app/main.py` |
| `CAREERRADAR_LLM_PROVIDER` | `none`, `google_genai`, or `openai` | No | `backend/app/agents/llm.py`, `llm_*.py` |
| `CAREERRADAR_LLM_MODEL` | Primary coaching/synthesis model (default `gemini-3.8-flash`) | No | `backend/app/agents/llm.py`, `explore.py` |
| `CAREERRADAR_EXTRACTION_MODEL` | Smaller extraction model (default `gemini-3.1-flash-lite`) | No | `backend/app/agents/llm.py`, `gemini_pdf.py` |
| `CAREERRADAR_LLM_API_KEY` | API key for Gemini or OpenAI | When LLM enabled | `backend/app/agents/llm.py`, `gemini_pdf.py`, `llm_requirements.py` |
| `CAREERRADAR_LLM_TEMPERATURE` | Sampling temperature (default `0.2`) | No | `backend/app/agents/llm.py` |
| `CAREERRADAR_LLM_MAX_TOOL_ROUNDS` | Max tool-call loop iterations per agent (default `3`) | No | `backend/app/agents/llm.py` |
| `CAREERRADAR_SEARCH_PROVIDER` | Search provider name (default `tavily`) | No | `backend/app/core/config.py` |
| `CAREERRADAR_SEARCH_API_KEY` | Tavily API key for job search, Explore, and fallback links | When live search enabled | `search.py`, `explore.py`, `links.py` |
| `CAREERRADAR_LINK_SEARCH_API_KEY` | Optional dedicated Tavily key for roadmap links | No | `backend/app/services/links.py` |
| `CAREERRADAR_SEARCH_ALLOW_ALL_DOMAINS` | Open domain discovery toggle (default `true`) | No | `backend/app/services/search.py` |
| `CAREERRADAR_SEARCH_ALLOWED_DOMAINS` | Comma-separated domain allowlist when open discovery is off | No | `backend/app/services/search.py` |
| `CAREERRADAR_SEARCH_LOCATION` | Default search location (`worldwide`) | No | `backend/app/services/search.py` |
| `CAREERRADAR_SEARCH_RESPECT_ROBOTS` | Honor `robots.txt` before fetching postings (default `true`) | No | `backend/app/services/search.py` |
| `CAREERRADAR_ALLOW_DEMO_FIXTURE` | Allow static Malaysia fixture fallback (default `false`) | No | `backend/app/services/search.py` |
| `CAREERRADAR_SEARCH_CACHE_TTL_MINUTES` | Job search cache TTL (default `360`) | No | `backend/app/services/search.py` |
| `CAREERRADAR_LINK_CACHE_TTL_MINUTES` | Learning link cache TTL (default `720`) | No | `backend/app/services/links.py` |
| `CAREERRADAR_MAX_CONCURRENT_RUNS` | Max concurrent assessment pipelines (default `2`) | No | `backend/app/services/pipeline.py` |
| `CAREERRADAR_EXPLORE_MAX_CONCURRENCY` | Max concurrent Explore dimensions (`D1`–`D5`, default `3`) | No | `backend/app/agents/explore_graph.py` |
| `CAREERRADAR_PUBLIC_RATE_LIMIT_PER_MINUTE` | Per-IP rate limit/min for `/api/uploads/*` & `POST /api/explore` (default `30`, `0` disables) | No | `backend/app/api/routes/uploads.py`, `explore.py` |
| `CAREERRADAR_EPISODIC_MEMORY_LIMIT` | Max retained episodic memory rows per user (default `50`) | No | `backend/app/agents/memory.py` |
| `CAREERRADAR_MAX_UPLOAD_BYTES` | Max PDF upload size in bytes (default `5242880`) | No | `backend/app/api/routes/uploads.py` |
| `CAREERRADAR_BUDGET_RM` / `CAREERRADAR_USD_TO_RM` | Budget cap (`150.0` MYR) and FX rate (`4.70`) | No | `backend/app/services/cost.py` |
| `CAREERRADAR_YOUTUBE_API_KEY`, `CAREERRADAR_GOOGLE_CSE_API_KEY`, `CAREERRADAR_GOOGLE_CSE_ID` | Optional link provider credentials (present in config/manifest) | No | `backend/app/core/config.py`, `render.yaml` |

---

## 16. Error Handling and Observability

- **Logging:** Standard Python `logging` configured at `INFO` level in `backend/app/main.py`. Contextual run/node logs (`run_id`, `agent`, `stage`, `exception_type`) are emitted without logging raw CV text or prompts (`backend/app/services/pipeline.py`).
- **Exception Handling:**
  - HTTP routes raise `HTTPException` (`400`, `401`, `403`, `404`, `409`, `413`, `422`, `502`/`503`).
  - Pipeline exceptions are caught in `pipeline.py`, logged by exception type, emitted as a `failed` SSE event, and persisted to `analysis_runs.error`.
  - Individual Explore dimensions catch exceptions in `explore_graph.py` so one failed dimension does not abort the remaining 4 dimensions.
- **SSE Keep-Alive & Replay:** `RunChannel.stream()` emits `: keep-alive\n\n` every 15 seconds on idle queues and replays missed frames using `Last-Event-ID` from in-memory history or `run_events` DB rows.
- **Restart Recovery:** On backend startup, `lifespan()` marks orphaned `queued`/`running` `AnalysisRun` records as `failed` (no automatic resume).
- **Monitoring / APM:** **Not Found.** No Prometheus, OpenTelemetry, or Sentry integration is present; observability relies on stdout logs, `/api/health`, and `/api/cost`.

---

## 17. Testing Architecture

- **Backend Unit & Integration Tests (`backend/tests/`, `pytest>=8.0`):**
  - 11 test modules: `test_api.py`, `test_audit_fields.py`, `test_auth.py`, `test_compliance_cost.py`, `test_events.py`, `test_graph.py`, `test_links.py`, `test_search.py`, `test_skill_roadmap.py`, `test_tools.py`, `test_validator.py`, plus shared fixtures in `conftest.py`.
  - **Execution Command:** `cd backend && python -m pytest -q`
  - **Mocking:** Tests run deterministically with offline fixtures/mocks without requiring live Gemini or Tavily credentials.
  - **Coverage Measurement:** `pytest-cov` is not configured in `requirements-dev.txt` (`Unknown` exact line coverage percentage).
- **Smoke Scripts (`backend/scripts/`):** `smoke.py`, `smoke_flow.py`, `db_tables.py` for end-to-end API flow verification.
- **Frontend Build & Type Checks:** `cd frontend && npm run build` (`tsc -b && vite build`).
- **Frontend E2E Tests:** Playwright is configured (`frontend/playwright.config.ts`, `testDir: "./e2e"`, `baseURL: "http://localhost:5173"`) and `frontend/e2e/` exists; no unit test runner (Vitest/Jest) is configured in `frontend/package.json`.
- **Missing Test Areas:** Automated live multi-client concurrent SSE fanout HTTP tests, concurrent `POST /api/runs` race-condition tests, and live external provider contract tests.

---

## 18. Complete Execution Lifecycle

1. **Startup (`uvicorn app.main:app`):** `create_app()` loads `Settings` from env / `backend/.env`, initializes SQLAlchemy `engine` (with SQLite WAL pragmas if SQLite), registers CORS and `enforce_user_ownership` middleware, and mounts all 7 routers under `/api`.
2. **Lifespan Initialization:** `init_db()` creates missing tables and applies additive column/index guards; orphaned `queued`/`running` `AnalysisRun` records are transitioned to `failed`.
3. **Client Boot (`frontend/src/main.tsx` → `App.tsx`):** Reads current pathname/query string, restores `sessionStorage` live session and Bearer token if present, and renders the active page.
4. **Request & Pipeline Execution:**
   - Synchronous REST requests execute directly (with PDF parsing offloaded to `run_in_threadpool`).
   - Assessment runs (`POST /api/runs`) persist `AnalysisRun`, register an in-process `RunChannel`, and spawn an async task acquiring the concurrency semaphore and running the LangGraph state machine on a worker thread.
   - Explore runs (`POST /api/explore`) persist `ExploreRun` and run the 5-dimension async research pipeline.
5. **Streaming & Persistence:** Progress events are pushed to all connected SSE subscriber queues and persisted to `run_events` (or `explore_facts`/`explore_summaries`).
6. **Completion & Cleanup:** On pipeline finish, `RunChannel.close()` sends `event: done`, the LangGraph checkpointer thread is deleted (`delete_thread`), and the task reference is discarded from `_RUN_TASKS`.
7. **Shutdown:** FastAPI `lifespan` exits cleanly; process-local channels, checkpoints, and cost counters are released with the process.

---

## 19. Architectural Dependencies and Coupling

- **Core Hub Modules:**
  - `backend/app/core/config.py` (`get_settings`) and `backend/app/db/base.py` (`SessionLocal`) are imported across nearly all routes, services, and agents.
  - `backend/app/db/models.py` centralizes all 16 ORM models (including a `use_alter=True` bidirectional reference between `users.selected_job_id` and `job_listings.id`).
- **Tight Coupling & Single Points of Failure:**
  - **Process-Local State:** `core/events.py` (`RunRegistry`), `agents/memory.py` (`InMemorySaver`), `services/pipeline.py` (`Semaphore`), `services/run_start.py` (`_RUN_TASKS`), `routes/explore.py` (`_EXPLORE_TASKS`), and `core/rate_limit.py` reside in Python process memory. Running >1 Uvicorn worker or >1 Render instance will break SSE delivery and concurrency limits. (`services/cost.py` now persists cumulative counters to `agent_memory` and restores on startup.)
  - **SQLite Write Contention:** Under SQLite, concurrent background writes rely on WAL mode + 30s `busy_timeout`, and Explore dimension persistence serializes writes with an `asyncio.Lock` when SQLite is active.
  - **External API Coupling:** Live job discovery, Explore research, and roadmap link retrieval all converge on Tavily (`search_api_key`), making Tavily rate limits/credits a shared bottleneck across features.

---

## 20. Architecture Summary

- **Overall Assessment:** CareerRadar AI (Plotos) is a well-structured, pragmatic **evidence-first modular monolith** suited for an MVP/competition deployment. Its strongest architectural decision is keeping numeric scoring, fairness filtering, and validation deterministic in Python while confining LLMs to extraction, relevance filtering, synthesis, and coaching with clean offline fallbacks.
- **Main Architectural Strengths:**
  - Deterministic Python math + explicit fairness guardrails (`fairness.py`) + RM150 budget accounting (`cost.py`).
  - Fixed, auditable LangGraph state machine with bounded retries (max 1) and DB-backed SSE event replay (`run_events`).
  - Zero-retention in-memory PDF parsing and anonymous SHA-256 Bearer capability tokens.
  - Full offline demo coverage (`/upload?demo=true` and `/explore?demo=true`) allowing UI testing and demos without consuming LLM or Tavily credits.
- **Main Architectural Weaknesses & Technical Limitations:**
  - Strictly limited to **single-instance, single-worker** deployment due to in-process SSE, checkpointer, semaphore, and rate-limiter state.
  - Render Free deployment stores SQLite and caches in ephemeral `/tmp` storage and experiences idle spin-down cold starts (unless overridden with external PostgreSQL).
  - Dual schema-management paths (`migrations/versions/` Alembic migrations alongside additive `_ensure_columns()` in `db/base.py`).
- **High-Complexity Components:** `backend/app/agents/nodes.py` (~950 lines), `backend/app/services/explore.py` (~1,020 lines), `backend/app/services/search.py` (~960+ lines), `frontend/src/pages/ExplorePage.tsx` (~1,025 lines after extracting `exploreDemo.ts`), and `frontend/src/App.tsx` (~760 lines).
- **Areas Requiring Further Investigation:**
  - Running the full async `pytest` suite (`test_api.py`, `test_graph.py`, `test_validator.py`, `test_skill_roadmap.py`) outside sandboxed Windows environments and inspecting `frontend/e2e/` test coverage.
  - Removing tracked runtime/build artifacts (`careerradar.db-shm`, `careerradar.db-wal`, `frontend-dev.log`, `tsconfig.tsbuildinfo`) from Git tracking when ready.
