# CareerRadar AI (Plotos) — Principal Architectural Analysis & Review

> **Basis of Evaluation:** This analysis is grounded exclusively in [`SOFTWARE_ARCHITECTURE.md`](SOFTWARE_ARCHITECTURE.md). It evaluates the system against its documented objectives (evidence-first career intelligence, deterministic scoring, privacy/fairness guardrails, RM150 API budget control, and MVP/demo deployability). No source code or existing documentation was modified.

---

## Phase 1: Architectural Mental Model

CareerRadar AI (Plotos) is a **single-process modular monolith** serving a **client-side routed React 19 SPA**:

- **Core Invariant:** Numeric calculations (match scores, skill demand frequencies, gap priorities, structural roadmap validation, and fact-grounding checks) are deterministic Python (`tools/deterministic.py`, `services/match.py`, `services/fairness.py`, `services/roadmap_validation.py`, `services/explore.py`), while LLMs (`gemini-3.8-flash` for coaching/synthesis, `gemini-3.1-flash-lite` for extraction) handle unstructured extraction, relevance filtering, synthesis, and coaching with offline deterministic fallbacks.
- **Two Asynchronous Execution Engines:**
  1. **Assessment Pipeline:** A fixed 8-node LangGraph `StateGraph` (`plan → profile → market → curriculum → validator → [retry≤1] → coach → finalize`) executed on a worker thread via `asyncio.to_thread`, bridged to the asyncio event loop and fanned out over in-process SSE (`core/events.py`) with DB persistence (`run_events`).
  2. **Explore Pipeline (F14):** An async procedural pipeline (`explore_graph.py`) running `D3` live skill demand concurrently while iterating sequentially across `D1`–`D5` (Tavily Search → Tavily Extract → LLM extraction → Python validation → LLM synthesis → DB persistence).
- **Persistence & Caching:** 16 SQLAlchemy 2.0 ORM models on SQLite WAL (default, ephemeral `/tmp/careerradar.db` on Render Free) or optional PostgreSQL, plus file-backed JSON caches (`.runtime` / `/tmp/careerradar-runtime`) and a `skill_aliases` DB cache.
- **Security & Cost Boundary:** Anonymous SHA-256 hashed Bearer tokens enforced by HTTP middleware (`enforce_user_ownership` in `main.py`), zero-retention in-memory PDF parsing, 14-attribute fairness stripping, and an in-process RM150 budget circuit breaker (`services/cost.py`).

---

## Phase 2: Architectural Quality Assessment

### A. Modularity and Separation of Concerns
- **Strengths:** Strong separation between deterministic math (`tools/deterministic.py`) and LLM invocation (`agents/llm.py`, `services/llm_*.py`); clear separation of fairness (`fairness.py`), cost accounting (`cost.py`), and auth (`core/auth.py`).
- **Weaknesses:**
  - **God modules** have accumulated: `frontend/src/pages/ExplorePage.tsx` (~1,220 lines), `backend/app/services/explore.py` (~1,020 lines), `backend/app/services/search.py` (~960+ lines), `backend/app/agents/nodes.py` (~950 lines), and `frontend/src/App.tsx` (~760 lines combining routing, session persistence, live/demo switching, and API orchestration).
  - **Dual orchestration paradigms:** Assessment uses LangGraph `StateGraph`, whereas Explore (`explore_graph.py`) is an async procedural pipeline despite living in `backend/app/agents/` and sharing similar SSE/persistence needs.
  - **Direct `SessionLocal` coupling:** Services, routes, auth middleware, and agent nodes open `SessionLocal()` directly with no unit-of-work or repository boundary, tightly coupling domain logic to SQLAlchemy session lifecycle.

### B. Maintainability
- **Strengths:** Linear 4-step Alembic migration chain, typed Pydantic v2 `CamelModel` schemas, and offline deterministic testing make the core system understandable and testable without live API keys.
- **Weaknesses:**
  - **Dual schema-management mechanisms:** Both Alembic migrations (`backend/migrations/versions/`) and startup DDL patching (`init_db()` / `_ensure_columns()` in `db/base.py`) exist simultaneously, creating schema drift risk between fresh migrations and startup-patched databases.
  - **Unused configuration surface:** `youtube_api_key`, `google_cse_api_key`, and `google_cse_id` remain in `config.py`, `render.yaml`, and `cost.py`, even though `services/links.py` currently uses Tavily only (§12).
  - **Custom SPA router in `App.tsx`:** Hand-rolled History API routing works for 7 routes but mixes navigation plumbing with assessment state management and `sessionStorage` versioning.

### C. Scalability
- **Hard Single-Process Ceiling:** Five core primitives are strictly process-local: `RunRegistry` (SSE fanout), `InMemorySaver` (LangGraph checkpointer), `asyncio.Semaphore(2)` (run concurrency), `_RUN_TASKS` (task lifecycle), and `CostCounters` (RM150 budget cap). Scaling to 2 Uvicorn workers or 2 Render instances immediately breaks SSE delivery, concurrency limits, and budget enforcement.
- **Appropriate for Current Scale?** For a competition MVP / low-traffic demo, a single-instance modular monolith is **appropriate**; however, the ephemeral `/tmp` SQLite + `/tmp` cache on Render Free undermines reliability even for a single-instance demo.

### D. Performance and Efficiency
- **Sequential Explore Bottleneck:** `explore_graph.py` executes `D1`–`D5` sequentially (`for dimension in DIMENSIONS`) rather than concurrently (§10.2, §19). Because each dimension performs external network I/O (Tavily Search + Tavily Extract + 2 LLM calls), latency is ~5x slower than bounded concurrent execution.
- **Synchronous Request-Path Bottlenecks:** `POST /api/jobs/{job_id}/roadmap` is synchronous (`def`, §7) while invoking Tavily link search and LLM generation, holding a threadpool worker for the entire LLM+search round-trip.
- **SQLite Write Contention Risk:** Under WAL mode + 30s `busy_timeout`, concurrent `RunEvent` writes, `ExploreFact` writes, and roadmap saves serialize on SQLite's single-writer lock.
- **Cache Volatility:** File-backed JSON caches in `/tmp/careerradar-runtime` on Render Free are wiped on every idle spin-down (~15 min), negating the 360-min job cache, 720-min link cache, and 7-day Explore cache precisely when budget protection matters most.

### E. Reliability and Fault Tolerance
- **Strengths:** Graceful degradation on LLM/Tavily failures (`run_structured_agent` returns `None`, Explore catches per-dimension exceptions so 1 failed dimension does not abort the other 4), bounded validator retry (`retry_count < 1`), SSE keep-alive (`15s`) + `Last-Event-ID` DB replay (`run_events`), and startup cleanup of orphaned `queued`/`running` runs.
- **Weaknesses:**
  - **No restart recovery for in-flight runs:** Interrupted runs are marked `failed` on restart (§6, §16); on Render Free, idle spin-downs or deploys terminate active runs and wipe `/tmp` SQLite + caches.
  - **Single external search SPOF:** All three live features (Job Search, Explore, Roadmap Links) depend on a single Tavily key (`CAREERRADAR_SEARCH_API_KEY` unless `CAREERRADAR_LINK_SEARCH_API_KEY` is separately configured), with no documented key-rotation or 429 backoff/circuit-breaker per provider.
  - **Observability gap:** No structured JSON logging, metrics, or error tracking (APM/Sentry/OpenTelemetry).

### F. Security
- **Strengths:** SHA-256 hashed 256-bit Bearer capability tokens (`secrets.token_urlsafe(32)`), `sessionStorage` storage (no cookies/CSRF surface), explicit CORS allowlist, 5 MB PDF limit with zero disk retention, and 14-attribute fairness stripping.
- **Weaknesses:**
  - **Confirmed Authorization Gap on `/api/explore/*`:** `enforce_user_ownership` (`main.py`, §13) explicitly checks `owns_user`, `owns_run`, `owns_job`, and `owns_roadmap`, but has **no `explore` ownership branch**; meanwhile `explore_runs` has an `owner_token_hash` column whose enforcement under production mode is unverified (§13, §20).
  - **Public Cost/Upload Abuse Surface:** `POST /api/uploads/cv` and `POST /api/uploads/curriculum` are unauthenticated (`Public`, §7) and invoke Gemini PDF parsing (`gemini_pdf.py`), allowing anonymous callers to burn Gemini API quota/budget if `CAREERRADAR_LLM_API_KEY` is enabled.
  - **Process-Local Budget Cap Resets on Restart:** Because `CostCounters` lives in RAM (`cost.py`), every Render Free spin-down/restart resets the RM150 counter to `0`, making the hard cap ineffective across restarts.
  - **Auth Disabled by Default in Development:** `requires_auth` is `False` when `CAREERRADAR_ENVIRONMENT=development` and `CAREERRADAR_AUTH_ENABLED` is unset; safe locally, but risky if misconfigured in staging/preview.

### G. Infrastructure and Deployment
- **Conflicting Deployment Topologies:** `vercel.json` declares a **monorepo multi-service Vercel config** (`careerradar-api` FastAPI service + `frontend` Vite service with `/api/(.*)` rewrites), while `DEPLOYMENT.md` and `render.yaml` describe a **split Vercel (frontend) + Render Free (backend)** deployment (§14). This dual deployment configuration creates operational ambiguity.
- **Render Free Ephemeral Storage Mismatch:** Using `/tmp/careerradar.db` and `/tmp/careerradar-runtime` works for disposable demos, but contradicts persistent features (saved roadmaps, `agent_memory`, `skill_aliases`, 7-day Explore cache, and RM150 budget tracking).

---

## Phase 3: Concrete Architectural Problems

| Problem ID | Component | Current Design | Problem | Root Cause | Impact | Severity | Evidence | Recommendation |
|---|---|---|---|---|---|---|---|---|
| **ARCH-01** | Auth Middleware & Explore Routes (`main.py`, `routes/explore.py`) | `enforce_user_ownership` checks ownership for `users`, `runs`, `jobs`, `roadmaps`, but omits `explore`; `explore_runs` has `owner_token_hash`. | Unverified / inconsistent authorization boundary on `/api/explore/{id}` and `/api/explore/{id}/events` (potential IDOR across users, or broken anonymous Explore in production when Bearer token is required). | F14 Explore was merged later with its own `ExploreRun.owner_token_hash` pattern rather than integrating into `enforce_user_ownership`. | Cross-user data access or broken Explore UX in production (`401`/`403` mismatch). | **Critical** | `SOFTWARE_ARCHITECTURE.md` §1, §7, §13, §20 | Unify Explore authorization: either enforce `owns_explore(explore_id, user_id)` in `enforce_user_ownership` or explicitly document and test capability-token verification on `/api/explore/*`. |
| **ARCH-02** | Public Upload Endpoints (`routes/uploads.py`, `services/gemini_pdf.py`) | `POST /api/uploads/cv` and `/curriculum` are public and invoke Gemini PDF parsing with no rate limiting. | Unauthenticated callers can trigger arbitrary Gemini API calls up to 5 MB per request. | Uploads occur before `POST /api/users` creates a session token. | Rapid API quota/budget exhaustion or DoS on single-worker Render Free instance. | **High** | `SOFTWARE_ARCHITECTURE.md` §7, §9, §13 | Add per-IP rate limiting (or lightweight session bootstrap before upload) and enforce `cost.budget_exceeded()` before `gemini_pdf.py` invokes Gemini. |
| **ARCH-03** | Cost Accounting (`services/cost.py`) | `CostCounters` stored only in process RAM (`_counters`), guarded by `threading.Lock`. | RM150 competition budget counter resets to `0` on every restart, redeploy, or Render Free idle spin-down. | Designed as an in-process counter for single-session MVP. | Silent budget overruns beyond RM150 in production/Render Free deployments. | **High** | `SOFTWARE_ARCHITECTURE.md` §1, §12, §14, §19 | Persist cumulative daily/global counters in the DB (e.g., a small `usage_counters` table) or reconcile from `analysis_runs` / `explore_runs` (`search_calls`, `llm_calls`) on startup. |
| **ARCH-04** | Ephemeral Storage on Render Free (`render.yaml`, `db/base.py`) | SQLite at `/tmp/careerradar.db` and JSON caches at `/tmp/careerradar-runtime`. | Every Render Free spin-down/redeploy wipes all user profiles, saved roadmaps, `skill_aliases`, `agent_memory`, and 7-day Explore / 12-hour link caches. | Render Free has no persistent disk mount. | Data loss for saved roadmaps and complete loss of cache hit rate (increasing Tavily/LLM spend). | **High** | `SOFTWARE_ARCHITECTURE.md` §14, §19, §20 | Provision an external free-tier PostgreSQL (Neon/Supabase) via `CAREERRADAR_DATABASE_URL` and move JSON caches into a DB cache table when persistent storage is needed. |
| **ARCH-05** | Explore Pipeline (`agents/explore_graph.py`) | `D1`–`D5` executed sequentially in a `for` loop; only `D3` skill demand runs concurrently. | High end-to-end latency (~5x single-dimension I/O time) for every uncached Explore run. | Simple sequential loop avoided SQLite lock contention and LLM RPM spikes. | Poor UX (long wait times, risk of hitting 180s frontend SSE timeout). | **High** | `SOFTWARE_ARCHITECTURE.md` §10.2, §12, §19 | Run `D1`–`D5` concurrently with `asyncio.gather` bounded by a small semaphore (e.g., `2`–`3` concurrent dimensions) and serialize SQLite writes with an `asyncio.Lock`. |
| **ARCH-06** | Schema Management (`db/base.py` & `migrations/versions/`) | Both Alembic migrations and startup `_ensure_columns()` DDL patching run on the same schema. | Dual source of truth for schema evolution; startup DDL can mask missing Alembic migrations or diverge across SQLite vs PostgreSQL. | Additive SQLite patching was kept alongside newly introduced Alembic migrations. | Migration drift, unexpected production PostgreSQL upgrade failures. | **Medium** | `SOFTWARE_ARCHITECTURE.md` §6, §8, §20 | Make Alembic the single schema source of truth in production (`alembic upgrade head` in deploy/start) and restrict `init_db()` DDL patching to local dev/tests. |
| **ARCH-07** | Deployment Configuration (`vercel.json` vs `render.yaml` & `DEPLOYMENT.md`) | `vercel.json` defines FastAPI + Vite multi-service rewrites, while `DEPLOYMENT.md` + `render.yaml` deploy backend on Render Free. | Ambiguous deployment topology; risk of accidentally deploying FastAPI as serverless functions on Vercel (where in-process SSE, `asyncio.create_task`, and SQLite fail). | Legacy or experimental Vercel service config remained in `vercel.json`. | Broken production deployments if someone deploys via `vercel.json` without `VITE_API_URL`. | **Medium** | `SOFTWARE_ARCHITECTURE.md` §4, §14 | Align `vercel.json` to SPA-only static rewrites (`/(.*) → /index.html`) if Render hosts the backend, or clearly separate configs. |
| **ARCH-08** | Monolithic Source Modules (`ExplorePage.tsx`, `explore.py`, `search.py`, `nodes.py`, `App.tsx`) | 5 files range from ~760 to ~1,220 lines each, mixing transport, state, business rules, and UI/rendering. | High cognitive load, elevated merge-conflict probability (already observed during contributor integration), harder unit testing. | Rapid feature iteration without periodic decomposition. | Slower feature velocity and higher regression risk on edits. | **Medium** | `SOFTWARE_ARCHITECTURE.md` §5, §20 | Split by responsibility (e.g., extract `DEMO_PROFILE` and sub-components from `ExplorePage.tsx`; extract Tavily HTTP/cache client from `explore.py`/`search.py`). |
| **ARCH-09** | Process-Local Runtime State (`events.py`, `memory.py`, `pipeline.py`, `run_start.py`) | SSE channels, LangGraph `InMemorySaver`, concurrency semaphore, and task references live in single-process memory. | Cannot scale beyond 1 worker / 1 instance; restarts kill active runs. | Pragmatic MVP design avoiding Redis/broker infrastructure. | Hard scalability ceiling; acceptable for MVP, blocker for multi-instance growth. | **Medium** (Low for MVP, High at scale) | `SOFTWARE_ARCHITECTURE.md` §6, §14, §19, §20 | **Keep for MVP**; document single-worker invariant clearly, and only introduce Redis pub/sub + Postgres checkpointer when traffic exceeds 1 instance. |
| **ARCH-10** | Dead / Unused Provider Config (`core/config.py`, `render.yaml`, `cost.py`) | `youtube_api_key`, `google_cse_api_key`, `google_cse_id` exist in config and Render manifest, while `services/links.py` uses Tavily only. | Misleads operators into provisioning unused credentials and clutters cost accounting. | `links.py` was simplified to Tavily-only without removing legacy config fields. | Minor operator confusion and dead code maintenance. | **Low** | `SOFTWARE_ARCHITECTURE.md` §12, §15 | Remove unused YouTube/Google CSE keys from `render.yaml`, `config.py`, and `cost.py` unless re-enabling those providers is planned. |
| **ARCH-11** | Missing Automated Verification & Telemetry (`tests/`, `e2e/`, `main.py`) | No `pytest-cov`, no frontend unit tests, unexecuted E2E specs, no structured logging/APM. | Regressions in frontend state/routing or concurrent SSE/run races can slip into production unnoticed. | Early-stage MVP prioritization. | Slower debugging and lower deployment confidence. | **Low** | `SOFTWARE_ARCHITECTURE.md` §16, §17 | Add `pytest-cov`, run Playwright smoke specs in CI, and emit structured JSON logs with `run_id`/`explore_id` correlation. |

> **Appropriate Designs (No Problem Manufactured):**
> - **Deterministic Python Scoring + Optional LLM Augmentation (§9):** Well-designed; keeps numbers auditable, testable, and immune to LLM hallucination.
> - **Fixed LangGraph `StateGraph` with Max-1 Retry (§10.1):** Appropriate; avoids runaway agent loops and unpredictable token spend.
> - **Modular Monolith vs. Microservices (§3):** Appropriate; splitting into microservices would add severe operational overhead for zero current benefit.
> - **Custom `fetch()` SSE Client (`frontend/src/api/client.ts`, §5):** Appropriate; native `EventSource` cannot send `Authorization: Bearer` headers.

---

## Phase 4: Architectural Optimization Opportunities

### Optimization 1: Bounded Concurrent Explore Pipeline (`D1`–`D5`)
1. **Current Architecture:** `explore_graph.py` loops sequentially over `D1`–`D5`; only `D3` live skill demand runs in parallel (§10.2).
2. **Proposed Architecture:** Execute `D1`–`D5` via `asyncio.gather` governed by an `asyncio.Semaphore(3)` (configurable), sharing a single `asyncio.Lock` around `_persist_dimension` when `settings.is_sqlite` is `True`.
3. **Why Better:** Overlaps external Tavily Search, Tavily Extract, and LLM network wait times while respecting LLM RPM limits and SQLite's single-writer constraint.
4. **Expected Benefits:** ~2.5x–3.5x reduction in Explore wall-clock latency; lower risk of hitting the 180s frontend SSE timeout.
5. **Trade-offs:** Slightly higher peak memory and burst RPM on Gemini/Tavily (mitigated by semaphore limit of 2–3).
6. **Implementation Complexity:** Low (~30–50 lines in `explore_graph.py`).
7. **Classification:** **Essential** for responsive Explore UX.

### Optimization 2: Shared Tavily HTTP & Cache Client
1. **Current Architecture:** `services/search.py`, `services/explore.py`, and `services/links.py` each implement their own Tavily HTTP calls, timeout handling, budget checks, and file-backed JSON caching (§12, §19).
2. **Proposed Architecture:** Consolidate into a single `services/tavily_client.py` providing `search()` and `extract()` with unified timeout, retry-on-429 backoff, `cost.record_search()` accounting, and pluggable cache backend (JSON file locally, DB table when persistent DB is configured).
3. **Why Better:** Eliminates duplicated HTTP/cache/error-handling code across 3 modules and makes future rate-limit handling or key-pool rotation a single-file change.
4. **Expected Benefits:** Higher cache consistency, centralized error handling, easier testing and cost enforcement.
5. **Trade-offs:** Small refactor across 3 service modules.
6. **Implementation Complexity:** Low–Medium.
7. **Classification:** **High-Value Optional** (strongly recommended).

### Optimization 3: DB-Backed Persistent Cache & Budget Counters (Paired with Free External Postgres)
1. **Current Architecture:** Render Free stores SQLite and JSON caches in ephemeral `/tmp`, and `CostCounters` lives in RAM (§14, §19).
2. **Proposed Architecture:** Point `CAREERRADAR_DATABASE_URL` to a managed PostgreSQL instance (already supported via `psycopg[binary]`) and store Tavily cache entries + cumulative API spend counters in two small relational tables (`search_cache`, `cost_ledger`) instead of `/tmp` files and RAM.
3. **Why Better:** Survives Render Free sleep/redeploy cycles without requiring paid persistent disks or Redis.
4. **Expected Benefits:** Preserves saved roadmaps, `skill_aliases`, 7-day Explore cache (drastically cutting Tavily costs), and enforces the RM150 budget accurately across restarts.
5. **Trade-offs:** Slight DB read/write overhead per cache lookup (negligible at MVP traffic).
6. **Implementation Complexity:** Medium.
7. **Classification:** **Essential** if deployed publicly on Render Free; **Optional** for local-only demos.

### Optimization 4: Unify Explore Authorization & Protect Public Upload Endpoints
1. **Current Architecture:** `enforce_user_ownership` omits `/api/explore/*`; `/api/uploads/*` is public and calls Gemini PDF parsing without rate limiting (§7, §13).
2. **Proposed Architecture:** Add explicit Explore ownership verification (`owns_explore` or verified capability token) in `main.py` / `explore.py`, and add a lightweight in-process per-IP token-bucket rate limiter + `cost.budget_exceeded()` check on `/api/uploads/*`.
3. **Why Better:** Closes the authorization gap and prevents anonymous quota drain without adding an external auth provider or Redis.
4. **Expected Benefits:** Consistent security posture across all routes and protected Gemini API budget.
5. **Trade-offs:** Requires ensuring anonymous Explore flows either obtain a session token first or pass their `ownerToken` header cleanly.
6. **Implementation Complexity:** Low.
7. **Classification:** **Essential** before public production exposure.

### Optimization 5: Decompose Oversized Modules (`ExplorePage.tsx`, `App.tsx`, `explore.py`, `nodes.py`)
1. **Current Architecture:** Five files exceed 750–1,200 lines, bundling data fixtures, UI sub-components, routing, and service logic (§20).
2. **Proposed Architecture:** Extract `DEMO_PROFILE` into `frontend/src/data/exploreDemo.ts`, split `ExplorePage.tsx` sub-components (`DimensionCard`, `SourcesPanel`, `SkillDemandPanel`, `PayBandsPanel`), and separate route state from API orchestration in `App.tsx` via custom hooks (`useAssessmentSession`).
3. **Why Better:** Dramatically reduces merge conflicts and improves readability without introducing Redux or heavy state libraries.
4. **Expected Benefits:** Faster onboarding, safer parallel team development, cleaner diffs.
5. **Trade-offs:** Minor file-move churn.
6. **Implementation Complexity:** Low.
7. **Classification:** **Optional** (high maintainability payoff for multi-contributor teams).

---

## Phase 5: Architectural Decision Review

| Architectural Decision | Classification | Reasoning |
|---|---|---|
| **Modular Monolith (FastAPI + SQLAlchemy)** | **KEEP** | Ideal for current team size, budget, and MVP scope. Avoids distributed-systems overhead while keeping clear internal module boundaries. |
| **Deterministic Python Math + Optional LLM Agents** | **KEEP** | Core architectural strength. Guarantees reproducible scores, fairness compliance, offline testing, and zero hallucinated percentages. |
| **Fixed 8-Node LangGraph `StateGraph` (Max 1 Retry)** | **KEEP** | Predictable cost, bounded execution, and transparent SSE progress. Far safer than autonomous supervisor loops under an RM150 budget. |
| **Anonymous SHA-256 Bearer Tokens + `sessionStorage`** | **KEEP** | Low-friction privacy-friendly UX suitable for students/demos; zero password storage liability. Just close the `/api/explore/*` ownership gap. |
| **Zero-Retention In-Memory PDF Parsing** | **KEEP** | Strong privacy posture; `run_in_threadpool` prevents event-loop blocking. |
| **Custom `fetch()` SSE Client (`api/client.ts`)** | **KEEP** | Necessary because native `EventSource` cannot send `Authorization` headers; backoff + `Last-Event-ID` replay is solid. |
| **SQLite Default + Optional PostgreSQL** | **IMPROVE** | Great local DX, but Render Free `/tmp` SQLite loses data and cache on idle spin-down. Use external Postgres in production and make Alembic the single schema authority. |
| **File-Backed JSON Cache + In-Memory `CostCounters`** | **IMPROVE** | Effective locally, but volatile on Render Free `/tmp` and process restarts. Move to DB tables for durability without adding Redis. |
| **Sequential `D1`–`D5` Execution in `explore_graph.py`** | **IMPROVE** | Unnecessarily slow; switch to semaphore-bounded `asyncio.gather` (2–3 concurrent dimensions). |
| **Custom History API Router in `App.tsx`** | **IMPROVE** | Acceptable at 7 routes, but tightly coupled to session state in a 760-line file. Extract routing/session hooks (no need for a heavy framework unless routes grow significantly). |
| **Dual `vercel.json` Multi-Service + `render.yaml` Config** | **RECONSIDER** | Conflicting deployment definitions risk deploying FastAPI onto incompatible Vercel serverless functions. Standardize on one documented topology. |
| **Dual Schema Sync (Alembic + Startup `_ensure_columns`)** | **RECONSIDER** | Redundant and prone to schema drift; standardize on Alembic for production deployments. |
| **Unused YouTube / Google CSE Config Fields** | **RECONSIDER** | Dead configuration in `config.py` / `render.yaml` while `links.py` is Tavily-only; prune unless actively planned. |
| **Playwright E2E Suite & Backend Line Coverage** | **INSUFFICIENT INFORMATION** | `SOFTWARE_ARCHITECTURE.md` §17 notes `frontend/e2e/` exists and `pytest-cov` is unconfigured; actual E2E assertions and coverage metrics cannot be evaluated without running/inspecting them. |
| **Explore Route Production Ownership Behavior** | **INSUFFICIENT INFORMATION** | §13 and §20 explicitly note that internal `ExploreRun.owner_token_hash` verification in `routes/explore.py` under `production` mode was not fully verified. |

---

## Phase 6: Prioritization

### Priority 1: Critical (Correctness, Security, Budget Integrity)
1. **Unify `/api/explore/*` authorization & ownership checks** (`ARCH-01`) — verify/enforce ownership consistently in production mode.
2. **Rate-limit & budget-guard public `/api/uploads/*` endpoints** (`ARCH-02`) — prevent unauthenticated Gemini quota drain.
3. **Persist `CostCounters` beyond process RAM** (`ARCH-03`) — ensure the RM150 cap actually holds across restarts/spin-downs.

### Priority 2: High Value (Substantial Reliability, Latency & Cost Impact)
4. **Parallelize Explore `D1`–`D5` with a bounded semaphore (`2`–`3`)** (`ARCH-05`) — cuts Explore latency ~2.5x–3.5x.
5. **Switch Render Free production DB to external PostgreSQL + DB-backed search cache** (`ARCH-04`) — eliminates data loss and preserves 7-day Explore / 12-hour link cache hit rates across spin-downs.
6. **Align `vercel.json` with the actual Vercel + Render deployment topology** (`ARCH-07`) — prevents accidental broken serverless API deploys.

### Priority 3: Optimization (Maintainability & Code Cleanliness)
7. **Consolidate Tavily Search/Extract + caching into one shared client** (`Optimization 2`) — removes duplication across `search.py`, `explore.py`, and `links.py`.
8. **Standardize schema upgrades on Alembic in production** (`ARCH-06`) — eliminates dual DDL drift.
9. **Decompose oversized files** (`ExplorePage.tsx`, `App.tsx`, `explore.py`, `nodes.py`, `ARCH-08`) and **prune unused YouTube/Google CSE config keys** (`ARCH-10`).

### Priority 4: Future Considerations (Only When Growth Justifies Complexity)
10. **Multi-worker / multi-instance horizontal scaling** (`ARCH-09`): Replace in-process `RunRegistry`, `InMemorySaver`, and `asyncio.Semaphore` with PostgreSQL-backed LangGraph checkpointing and Redis pub/sub (or DB polling) **only** when single-instance concurrency becomes a measured bottleneck.
11. **Structured JSON logging, APM/error tracking, and CI test coverage (`pytest-cov` + Playwright)** (`ARCH-11`).

---

## Phase 7: Final Architectural Verdict

### 1. Overall Assessment
CareerRadar AI (Plotos) has a **fundamentally sound, pragmatic MVP architecture**. Its core engineering instincts — modular monolith, deterministic Python scoring, bounded LangGraph workflows, zero-retention PDF parsing, fairness guardrails, and offline demo snapshots — are well matched to its product goals and RM150 budget constraint. Its main weaknesses are **not** structural over-engineering, but rather **MVP shortcuts that break down under Render Free's ephemeral lifecycle** (RAM-only budget counters, `/tmp` SQLite/caches, sequential Explore I/O) and **post-merge inconsistencies** (Explore auth boundary, dual schema patching, conflicting `vercel.json`).

### 2. Architectural Scores (1–10)

| Dimension | Score | Evidence-Based Justification |
|---|---|---|
| **Modularity** | **6.5 / 10** | Good macro separation (deterministic tools vs. LLM agents vs. services), dragged down by 5 oversized files (760–1,220 lines), direct `SessionLocal` coupling, and duplicated Tavily client/cache logic across 3 services (§4, §12, §20). |
| **Maintainability** | **6.5 / 10** | Clean Pydantic v2 schemas, linear Alembic migrations, and offline tests are strong; penalized by dual schema sync (`_ensure_columns` + Alembic), unused YouTube/CSE config, and monolithic UI/service files (§8, §15, §20). |
| **Scalability** | **5.0 / 10** | Explicitly hard-capped at 1 worker / 1 instance due to 5 process-local state holders (`RunRegistry`, `InMemorySaver`, `Semaphore`, `_RUN_TASKS`, `CostCounters`) and SQLite single-writer locking (§6, §14, §19). Acceptable for MVP, restrictive beyond it. |
| **Performance** | **6.0 / 10** | Smart use of smaller extraction model (`gemini-3.1-flash-lite`), `run_in_threadpool` for PDFs, and multi-tier caching; hurt by sequential `D1`–`D5` Explore execution, sync roadmap generation, and `/tmp` cache wipes on Render Free (§9, §10.2, §14). |
| **Reliability** | **6.5 / 10** | Strong graceful degradation on LLM/Tavily errors, bounded 1-retry validator, per-dimension Explore isolation, and SSE `Last-Event-ID` DB replay; undermined by ephemeral `/tmp` DB loss and non-resumable runs on Render Free restarts (§10, §14, §16). |
| **Security** | **6.5 / 10** | Strong capability-token hashing, `sessionStorage` isolation, CORS allowlist, zero-retention PDFs, and fairness stripping; penalized by the `/api/explore/*` ownership middleware gap, unauthenticated Gemini-backed uploads, and volatile RAM budget enforcement (§7, §13). |
| **Infrastructure Efficiency** | **7.0 / 10** | Appropriately lean (Vercel static SPA + single Render Free Python worker + no unnecessary brokers/containers), penalized by `vercel.json` vs. `render.yaml` topology ambiguity and `/tmp` cache loss (§14). |
| **Overall Architectural Quality** | **6.5 / 10** | **Solid, well-scoped MVP architecture** that can reach production-grade reliability (~8.0/10) with targeted, low-complexity fixes rather than a rewrite. |

### 3. Recommended Target Architecture (Pragmatic, Zero Unnecessary Infrastructure)

Keep the **single-service modular monolith** and **React SPA**, while hardening persistence, security, and Explore concurrency:

```mermaid
flowchart LR
    User["Browser"] --> Vercel["Vercel Static SPA (vercel.json SPA-only)"]
    Vercel -->|"HTTPS REST + SSE"| API["FastAPI Monolith (1x Worker on Render)"]

    subgraph HardenedMonolith["Hardened Modular Monolith (No Microservices / No Redis Yet)"]
        API --> Guard["Unified Auth + Ownership MW (incl. /explore) + Upload Rate Limiter"]
        Guard --> Routes["Thin Routes"]
        Routes --> LG["LangGraph Assessment Graph (≤1 Retry)"]
        Routes --> Exp["Bounded-Parallel Explore Pipeline (Semaphore 2-3)"]
        LG --> TavilyClient["Shared Tavily Client (Search/Extract + Backoff)"]
        Exp --> TavilyClient
        Routes --> TavilyClient
        LG --> LLM["LLM Wrapper (gemini-3.8-flash / 3.1-flash-lite)"]
        Exp --> LLM
    end

    TavilyClient --> PG[("Managed PostgreSQL (Data + Search Cache + Cost Ledger via Alembic)")]
    API --> PG
    TavilyClient --> Tavily["Tavily API"]
    LLM --> Gemini["Google Gemini / OpenAI API"]
```

### 4. Prioritized Improvement Roadmap

| Phase | Action Items | Target Outcome |
|---|---|---|
| **Immediate (Before Public Launch)** | 1. Fix `/api/explore/*` ownership enforcement (`ARCH-01`).<br>2. Add rate limiting + budget guard to `/api/uploads/*` (`ARCH-02`).<br>3. Align `vercel.json` with Render backend (`ARCH-07`). | Closed authorization/abuse gaps and unambiguous deployment. |
| **Short-Term (Stabilization)** | 4. Persist `CostCounters` + search cache in managed PostgreSQL (`ARCH-03`, `ARCH-04`).<br>5. Parallelize Explore `D1`–`D5` with bounded semaphore (`ARCH-05`). | Durable saved roadmaps, real RM150 budget cap, 7-day cache survival, ~3x faster Explore. |
| **Medium-Term (Maintainability)** | 6. Consolidate shared Tavily client (`Optimization 2`).<br>7. Make Alembic the sole prod migration path (`ARCH-06`).<br>8. Decompose oversized files & prune unused YouTube/CSE config (`ARCH-08`, `ARCH-10`). | Lower merge-conflict rate, cleaner codebase, faster onboarding. |
| **Scale-Triggered (Future Only)** | 9. Introduce Postgres LangGraph checkpointer + Redis pub/sub SSE (`ARCH-09`) and structured logging/APM (`ARCH-11`) **only** if traffic exceeds single-worker capacity. | Horizontal multi-worker scaling without premature complexity. |
