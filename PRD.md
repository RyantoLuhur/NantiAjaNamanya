# Plotos - Product Requirements Document

**Version:** 6.2 (Codebase-aligned baseline; DeepSeek `deepseek-flash`, 2-mode Assessment, universal SerpApi country fallback + auto Tavily fallback, Overdrive Ranked Jobs + slide-over `JobDetailDrawer`, on-demand per-skill Roadmap, Capstone Reviewer, `/account` Workspace, `dev:dummy` snapshot mode) | **Competition:** XMUM AI Agent Innovation Competition 2026 | **Submission deadline:** 16 Dec 2026 | **Final:** 20 Dec 2026

### 6.2 implementation baseline (5 Dec 2026)

Repo has React 19 + TypeScript + Vite 6 + Tailwind CSS v4 frontend and FastAPI + SQLAlchemy 2 + LangGraph backend. All main routes (`/`, `/explore`, `/intake`, `/confirm`, `/jobs`, `/gaps`, `/roadmap`, `/account`) call live `/api` backend directly; offline UI/design editing supported via `npm run dev:dummy` (`VITE_ENABLE_LIVE_API=false`, `frontend/src/data/designSnapshot.ts`).

| Area | Current codebase status |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 6, Tailwind v4. Typed API client + authenticated fetch-based SSE. 2-mode assessment intake (`Find Job` 5-step vs `Check Curriculum` 3-step), `Explore` (`/explore`), `My workspace` (`/account`) w/ Capstone Reviewer, distilled `RankedJobsPage` w/ Overdrive UX (scrollable `Market Snapshot`, Skill Filter, live deterministic `What-If` Skill Simulator + 60fps FLIP re-ranking + `AnimatedScore` SVG ring + View Transitions + keyboard nav `↑/↓/j/k`, `Enter`, `Esc`), and responsive slide-over `JobDetailDrawer` (desktop right 560px / mobile full-screen). `VITE_API_URL` selects deployed backend; Vite proxies `/api` to `localhost:8000` in dev; `npm run dev:dummy` loads anonymized snapshot offline. |
| Backend | FastAPI + Pydantic v2 + SQLAlchemy 2. Email/password accounts (`PBKDF2-SHA256`) + capability tokens (`Bearer`, `X-Explore-Token`) protect user-owned profiles, runs, jobs, roadmaps, capstone reviews, and explore runs. Rate limits (`backend/app/core/rate_limit.py`). CORS credentials disabled; explicit methods/headers. |
| LLM & Extraction | Default provider `deepseek` (`deepseek-flash`, `base_url=https://api.deepseek.com`, `llm_thinking_enabled=False`, `llm_agent_notes=False`). OpenAI-compatible native JSON mode. PDF text extracted locally via `pypdf` (max 5 MB, unstored). Curriculum matching uses LLM (`map_requirements_to_courses`) without hardcoded keyword overrides when LLM is active. `none` provider supported for deterministic offline tests. |
| Search & Cache | Live job discovery: SerpApi Google Jobs primary (universal 3-step page-0 country fallback: `location`+`gl`+`hl="en"` -> fold location into `q` dropping `location`/`hl` -> drop `gl`; extracts `thumbnail`, `detected_extensions`, `job_highlights`, `apply_options`, full `4000`-char paragraph-preserved `description`; 6h cache), automatic fallback to Tavily live search (`Tavily live search (SerpApi fallback)`) on 0 results/error. Explore D1-D5: Tavily Search/Extract (7d cache), bounded-parallel (`explore_max_concurrency=3`). Capstone URL extraction: Tavily Extract only. Learning links: Tavily web (12h cache). |
| Assessment | Fixed LangGraph flow (`plan -> profile -> market -> curriculum -> validator -> finalize`), rule-first Validator, one-time retry, deterministic Python scoring, `curriculumOnly` 3-step mode (no CV needed). Target Role & Location sit in Step 3 (`RankedJobsPage`). Roadmaps are generated strictly on-demand in Step 5 for 1 selected job + 1 skill. |
| Capstone & Workspace | `/account` (`My workspace`): 8-block workspace (`Next step`, editable `My profile`, `Learning progress`, `Jobs` summary, `Saved jobs` w/ `Interested/Applied/Interview` status, `Saved roadmaps`, `Recent history`). **Capstone Reviewer** (`/roadmap` Prove node & `/account` shortcut): untrusted-data isolation, Python verbatim quote verification (1x retry then downgrade), 3 improvement tips, explicit confirmation required before level update & score recalculation. |
| Data & Concurrency | SQLite default (WAL + 30s busy timeout) or PostgreSQL (`psycopg`). Alembic manages migrations. SQLite cost counters persist atomically to `runtime_data_dir/cost_counters.json` (no nested SQLite write locks); PostgreSQL persists to `agent_memory`. `pipeline.py` `_persist_event()` retries transient SQLite locks (4x backoff) non-fatally. |
| Runtime state | Process-local task/SSE registry (`max_concurrent_runs=2`) + LangGraph checkpoints cleaned post-run; episodic memory retention `50`. Run events persisted for replay. Single-instance deployment until shared broker added. |
| Automated tests | 32 core backend unit tests pass (`test_auth.py`, `test_tools.py`, `test_links.py`, `test_compliance_cost.py -k "not job_listings"`, incl. curriculum-only coverage + cost persistence). Frontend `tsc -b && vite build` passes cleanly. |
| Hosting | **Frontend: Vercel. Backend: Render Web Service.** `vercel.json` builds SPA; `render.yaml` runs FastAPI on persistent SQLite disk. Set `VITE_API_URL` (Vercel) and `PLOTOS_CORS_ORIGINS` (Render). API keys in env vars. |
| Security & ops | Capability tokens hashed in DB; raw token returned once to browser session. Uploaded PDFs parsed statelessly, not stored. Budget cap tracked at `RM150` (`usdToRm=4.7`) via `/api/cost`. |

## 1. What Changed in v5.0 - v6.2

| Version | Key changes |
| --- | --- |
| v5.0 | Merged Curriculum Agent into **Profile Analyst**; defined agent personas/tools/memory (Sec 8); added Reassess (F11); Validator 1-retry loop; live permitted search + 19-row offline fixture only; open role families; international market scope; React+TS (Vite) frontend. |
| v5.2 | Switched agent framework from Google ADK to **LangChain + LangGraph**. Orchestrator implemented as code workflow graph (lower cost, repeatable). |
| v5.3 | Universal scope: any discipline, any location/worldwide/remote; LinkedIn & Glassdoor first-class permitted sources. |
| v5.4 | On-demand per-skill roadmap generation from Gap view; LLM hour estimates labelled `llm_estimate`; draft save/discard. |
| v5.6 | Added **F14 Career Deep Dive** (Explore): sourced 5-dimension profile (`D1-D5`), Tavily Search/Extract, strict grounding (`V1-V14`), no roadmap/match score inside Explore. |
| v6.0 | Rebranded UI to **Plotos**. Migrated default LLM to **DeepSeek (`deepseek-flash`, non-thinking)** + local `pypdf` + lean extraction schemas. Added **2-Mode Assessment** (`Find Job` 5-step vs `Check Curriculum` 3-step w/o CV). Primary job search **SerpApi Google Jobs**. Bounded-parallel Explore `D1-D5` + `validate_text()` citation fix + `IP Lawyer (Beijing)` demo mode. Token-gated Explore (`X-Explore-Token`), public rate limiter (`30/min`), atomic JSON SQLite cost persistence, non-fatal `run_events` lock retry. |
| v6.1 | Added email/password `/account` workspace (`PBKDF2-SHA256`, saved jobs w/ status tracking, saved roadmaps, history) + **Capstone Reviewer** (Tavily Extract, verbatim quote verification w/ 1x retry, explicit confirmation before skill-level update). |
| **v6.2** | Universal 3-step SerpApi country fallback + automatic SerpApi->Tavily fallback (`search.py`). Full SerpApi metadata plumbing (`company_logo_url`, `details_json`: `job_highlights`, `apply_options`, `employment_type`, `work_mode`, `salary_range`, `posted_ago`, `4000`-char `description`). Responsive slide-over `JobDetailDrawer` (desktop 560px / mobile full-screen). Distilled `RankedJobsPage` + **Overdrive UX** (scrollable Market Snapshot, Skill Filter, live What-If Skill Simulator + 60fps FLIP re-ranking + `AnimatedScore` SVG ring + View Transitions + keyboard nav `↑/↓/j/k`, `Enter`, `Esc`). Offline `npm run dev:dummy` design snapshot mode (`designSnapshot.ts`). |

## 2. Product Summary

Plotos is a universal multi-agent career & curriculum intelligence platform for university students, fresh graduates, and educators across **all majors and geographies**. Role-agnostic: supports internships/entry-level roles worldwide or remote. Three paths:
1. **Explore (F14):** Sourced 5-dimension occupation intelligence (`D1-D5`) with verified citations.
2. **Check Curriculum (3-step):** Upload university curriculum PDF -> confirm courses -> measure deterministic curriculum coverage % against live job postings (no CV needed).
3. **Find Job (5-step):** Upload CV (+ optional curriculum) -> confirm profile -> ranked live postings -> skill gaps -> on-demand per-skill roadmap with verified links.

**Tagline:** Understand the market. Identify your gaps. Build your future.
**Theme fit:** Education, Teaching & Research Support; Information Management & Retrieval.

## 3. Problem Statement

Students preparing for internships/first jobs face 5 problems:
1. **Unclear employer demand:** Job ad skill lists scattered, inconsistent.
2. **No objective baseline:** CV keywords do not prove proficiency.
3. **No learning priority:** Students study low-demand tools first.
4. **Hidden curriculum-to-industry gap:** Unclear which job skills degree covers now, schedules later, or omits.
5. **Untraceable AI advice:** Generic chatbots give unverified claims without sample size or sources.

**Boundary:** Accepts **any target role** in **any location**. Demo includes cross-discipline examples (AI Engineer, Chemical Engineer, IP Lawyer) without hardcoded taxonomy limits.
**Validation plan (before 16 Dec):** Interview XMUM Career Services (`careerservices@xmu.edu.my`) + 5-10 students; record 3-5 findings for pitch slides.

## 4. Target Users

- **Primary (Find Job):** Final-year university students & fresh graduates worldwide across all majors targeting internships/entry-level roles.
- **Primary (Check Curriculum / Explore):** Year 1-2 students without full CV checking degree relevance against live market demand.
- **Secondary (Institutional):** Career Services Offices & faculty benchmarking programme curricula against current hiring requirements.

## 5. Differentiation

1. **Job-first live matching:** Ranks real postings against confirmed profile or curriculum.
2. **Curriculum-to-industry alignment:** Classifies job requirements into *Covered*, *Scheduled later*, *Not found in provided curriculum*, or *Unclear* — usable even without CV.
3. **Evidence-first:** Every job, stat, fact chip, and gap links to source URL, sample size `N`, and retrieval date.
4. **Deterministic Python math + explicit estimate labels:** Scores, percentages, demand, ranking, priority computed in Python; Validator audits before display; LLM hour estimates always labelled `llm_estimate`.

## 6. MVP Scope

### 6.1 Core flow (must work end-to-end)

- **Find Job (5-step):** Intake (CV + optional curriculum, study status/year) -> Confirm profile/courses -> Ranked Jobs + Market Snapshot -> Skill Gaps -> On-demand per-skill Roadmap + progress tracking.
- **Check Curriculum (3-step):** Intake (Curriculum PDF only, study status/year) -> Confirm Courses -> Curriculum Insights (live postings ranked by `curriculum coverage %` + Market Snapshot; stops cleanly at Step 3 with CTA to add CV).
- **Explore (F14):** Enter occupation + location -> optional 1-round clarification -> 5-dimension sourced profile -> bridge to Find Postings or Compare with Profile.

### 6.2 Features

| # | Feature | Priority | Notes |
| --- | --- | --- | --- |
| F1 | Profile & CV upload (PDF) | Must | Required for Find Job mode (max 5 MB); editable extracted skills, education, projects, experience. |
| F2 | Academic context & curriculum upload | Must | Study status (studying/graduated) + current year. Required for Check Curriculum mode, optional for Find Job. Text-based PDF -> editable course table. |
| F3 | Profile Analyst (3 modes) | Must | `CV only`, `CV + curriculum`, `Curriculum only`. Skill levels w/ evidence type; requirement-to-course mapping (4 statuses). |
| F4 | Job discovery | Must | Live SerpApi Google Jobs (primary) + Tavily fallback across permitted international sources. User location or worldwide/remote. 6h per-query cache + last-run fallback. |
| F5 | Job matching & ranking | Must | Deterministic match % (CV mode) or curriculum coverage % (Curriculum-only mode), sorted best first. |
| F6 | Market snapshot | Must | Per-role skill demand chart computed from current run postings with `N`, source, search date, `(cached)` indicator, `N < 30` warning. |
| F7 | Career Gap Analyzer | Must | Current vs target level, High/Medium/Low priority, curriculum status; `scheduled` courses shown separately. |
| F8 | On-demand skill roadmap & links | Must | Single selected gap: sequential `Learn`/`Build`/`Prove` steps (None->Int 6-8, Beg->Int 3-4), specific topic, 1 exercise, unique advice, LLM hour estimate, up to 5 Tavily links, 1 capstone `Prove` step last. Save/Discard draft. |
| F9 | Progress tracking | Must | Mark step done, self-reported vs evidence-linked project URL. |
| F10 | Evidence Validator | Must | Rule-first checks, 1 retry loop, confidence label, warnings for weak/stale evidence. |
| F11 | Reassess + new-posting check | Should | Re-runs search, flags new matching postings, updates roadmap from evidence-linked progress. |
| F12 | Historical trend comparison | Future | Multi-run longitudinal tracking. |
| F13 | Scheduled Early Warning | Future | Continuous background monitoring. |
| F14 | Career Deep Dive (Explore) | Should | Shipped Quick mode (`D1-D5`), parallel Tavily Search/Extract, `V1-V14` grounding, `/explore?demo=true`. Deep mode (`D6-D7`) stretch. |
| F15 | Capstone Reviewer | Must | Optional 2-screen review from `/roadmap` (`is_capstone`) or `/account`. PDF (`pypdf`, max 5 MB) or URL (Tavily Extract), untrusted-data isolation, Python verbatim quote verification (1x retry then downgrade), 3 tips, explicit confirmation before skill level update & score recalculation. |
| F16 | Personalized Workspace (`/account`) | Must | Email/password auth (`PBKDF2-SHA256`), 8-block workspace: `Next step`, editable `My profile`, `Learning progress`, `Jobs` summary, `Saved jobs` (`Interested/Applied/Interview`), `Saved roadmaps`, and `Recent history` (top 3 Explore/Assessment runs). |

### 6.3 Out of scope

Auto-applying to jobs, recruiter messaging, interview simulation, exhaustive scraping, standing job dataset, automated skill testing, scanned/handwritten PDFs, claiming university "does not teach" skill from course title alone.

## 7. Functional Requirements

### 7.1 Profile, CV and academic context

- **Find Job mode:** CV PDF required (max 5 MB). Extract skills, education, projects, experience, target roles via `pypdf` + lean JSON schema.
- **Check Curriculum mode:** Curriculum PDF required (max 5 MB); CV omitted.
- Skill evidence types: *CV mention*, *project evidence*, *self-assessed*, *assessment-verified* (future). CV-only skill defaults low confidence until confirmed or project-linked.
- User edits/adds/deletes any extracted item in Step 2 before scoring.
- Capture `study_status` (studying/graduated) and `current_year` (studying only). Without curriculum, run CV-to-job only; never fabricate coverage.

### 7.2 Profile Analyst: CV and curriculum analysis

One agent, three modes:

| Mode | Input | Output |
| --- | --- | --- |
| CV only | CV | Skills w/ level + evidence type, experience, personal gaps |
| CV + curriculum | CV + curriculum + study year | All above + 4-status curriculum coverage per job requirement |
| Curriculum only | Curriculum + study year | Confirmed course table + deterministic `curriculum coverage %` per live job (stops at Step 3) |

**Curriculum handling:**
- Text-based PDF -> extract course name, description, learning outcomes, year/semester -> editable course table confirmed in Step 2.
- LLM maps job requirements to courses semantically; Python assigns status using course year vs `current_year` (when `bool(user.current_year)` set).

**Coverage statuses:**
1. **Covered:** Completed or current course has explicit supporting evidence.
2. **Scheduled for a later year:** Relevant course in later year/semester (not urgent gap).
3. **Not found in the provided curriculum:** No relevant course evidence found.
4. **Unclear:** Broad title, missing details, or low mapping confidence.

**Rules:** Never say "university does not teach this" — say **'Not found in the provided curriculum'**. Show matched course, year/semester, explanation, confidence. Course listing != mastery. Hide coverage statuses if no curriculum uploaded.

### 7.3 Job discovery and market statistics

**Job discovery:**
- No standing dataset. 19-row seeded fixture used only when `allow_demo_fixture=True` (disabled by default in live mode) and disclosed as static sample.
- Live search via **SerpApi Google Jobs** (primary) with universal 3-step page-0 country fallback (`location`+`gl`+`hl="en"` -> fold location into `q` dropping `location`/`hl` -> drop `gl`), automatically falling back to **Tavily live search** (`Tavily live search (SerpApi fallback)`) when SerpApi returns 0 postings or errors and `CAREERRADAR_SEARCH_API_KEY` is configured. Respect `robots.txt` (`search_respect_robots=True`) and source terms.
- Store title, company, `company_logo_url` (`thumbnail`), location, experience level, `details_json` (`employmentType`, `workMode`, `salaryRange`, `postedAgo`, `jobHighlights` Qualifications/Responsibilities/Benefits, `applyOptions`), full `4000`-char paragraph-preserved `description`, original URL, source, date found, posting date, validation status.
- Deduplicate by canonical URL or `company + title + location`. Flag expired/unverifiable postings.
- **Fallback:** On search failure, use cached/last successful run labelled w/ retrieval date, provider, scope. Unmatched custom role returns clean empty state.

**Market statistics:**
- Computed in Python from current run's valid postings: `skill_demand = mentions / total_valid_postings`. Skills normalised and tagged required/preferred.
- Rendered in sticky scrollable **Market Snapshot** (`max-h-[320px]`) showing `N`, source, search date, `(cached)` if cache hit, `'Low sample size'` warning if `N < 30`. Clicking a skill filters job cards; clicking `+ What-if` (CV mode) simulates learning that skill in real time.

### 7.4 Job matching, ranking, and detail drawer

- **Find Job mode:** Python computes match score from required/preferred skills, confirmed levels, experience/education. Distinguishes *missing* vs *unconfirmed* skills. Unconfirmed skill banner (`Confirm <Skill>`) shown only in CV mode (`!curriculumOnly`).
- **Check Curriculum mode:** Python computes deterministic `curriculum coverage %` (`covered / total_requirements`), separates `Covered by courses`, `Scheduled later`, `Not in curriculum`, hides CV-only unconfirmed banner & What-If simulator.
- **Overdrive UX (`RankedJobsPage.tsx`):** Distilled cards (max 3 truncated skill pills + `+N more`, single primary CTA), `AnimatedScore` SVG ring + `rAF` tween, live **What-If Skill Simulator** w/ 60fps FLIP `translateY` re-ranking + `+N%`/`↑N` delta pills, View Transitions API drawer open, keyboard nav (`↑`/`↓`/`j`/`k`, `Enter`, `Esc`), `prefers-reduced-motion` compliant.
- **Slide-over `JobDetailDrawer`:** Clicking any card opens right slide-over drawer on desktop (`sm:max-w-[560px]`) / full-screen sheet on mobile without losing list scroll/rank: sticky header (logo, title, company, location, work/schedule type, `via` source, salary), score + grouped skills (with simulated tags), ordered `Qualifications -> Responsibilities -> Benefits` highlights, collapsible full description (`Show full description`), extra `applyOptions`, and sticky footer (`Analyze skill gaps` + external `View original posting ↗`).
- Rank best-first. Label every score: **profile-to-requirement match, not hiring probability.**

### 7.5 Career Gap Analyzer

- Lists each skill for selected job: current level, target level, gap size, priority, curriculum status (if provided).
- `Priority = demand_frequency * required_weight * gap_size` (+ prerequisite adjustment) -> High / Medium / Low. Fallback to job's required/preferred flag if demand unavailable.
- Show evidence citation (e.g. `'78% of 41 postings, live search, worldwide, 5 Dec 2026'`). Separate later-year courses as `'coming in your curriculum'`.

### 7.6 Skill roadmap, advice and learning links

User-controlled plan for **one selected skill gap** (list view + clickable learning map + detail modal).

**Trigger & scope:**
- Actionable gaps (`learn`, `unclear`, `prove`) show **Show roadmap** -> `/roadmap?jobId=<jobId>&skill=<skill>`. `scheduled` gaps stay muted.
- Never mixes skills; never auto-generates for all gaps. Optional inputs: `hoursPerWeek`, `targetDate`.

**LLM generation & validation contract:**
- Sequential steps tagged `Learn`/`Build`/`Prove`. Count adapts to gap: `None -> Intermediate` 6-8 steps; `Beginner -> Intermediate` 3-4 steps.
- Each step: specific topic (reject generic terms: research, communication, analysis, management, leadership), 1 exercise, positive LLM hour estimate (`estimateSource: "llm_estimate"`), unique advice (no duplicates across steps), milestone, up to 5 Tavily links.
- Exactly 1 capstone step (`Prove`, `is_capstone=True`) as **last step** (publish public proof artifact linked from CV).
- **No template fallback:** Validation failure or unavailable LLM raises `RoadmapScopeError`.
- Python sums LLM hour estimates only; never alters scores/demand/priority.

**Draft & save flow:**
- `POST /api/jobs/{jobId}/roadmap` returns unsaved draft.
- **Save to my roadmap** -> `POST /api/jobs/{jobId}/roadmap/save` (`replace: false`; on `409`, confirm before `replace: true`). **Discard** clears draft w/o API call. **Regenerate** replaces on-screen draft only.
- `GET /api/jobs/{jobId}/roadmap?skill=<skill>` loads saved roadmap (`user + job + skill`).

**Marking & re-plan:**
- Per-step controls: **I already know this**, **Not sure**, **I need to study this** (default).
- `'already known'` collapses step, Python re-sums remaining LLM hours, labelled `self-reported` (does not alter job match score). Adding project link converts to evidence-linked progress (feeds F11 Reassess).
- If capacity given and summed hours exceed capacity, Coach flags over-budget and proposes priority/postponement.

**Learning links (Tavily only):**
- Python builds query from skill + topic + level -> Tavily search (12h cache) -> deduplicate, filter malformed URLs, rank by relevance/reputation -> keep <= 5 (prefer free, no tier badges) -> `check_link(url)` when live check enabled.
- Coach selects only from Python-returned URLs; Validator rejects any non-run URL. Empty result shows `"No verified resource found"` + suggested search phrase. One `'Find more'` refresh per node max.

**Example (Junior Data Analyst, SQL, Beginner -> Intermediate, 4 steps):**
> Step 1 · Learn (est. 4h): SELECT, WHERE, JOIN across 2 tables. Exercise: 10 queries on sample sales table.
> Step 2 · Learn (est. 6h): GROUP BY, HAVING, window functions. Exercise: weekly revenue w/ running total.
> Step 3 · Build (est. 8h): Small sales dashboard backed by 3 business queries.
> Step 4 · Prove (est. 2h, capstone, last): Publish repo w/ 30-second README, link on CV.

### 7.7 Evidence validation

Validator checks before display:
1. Stats carry `N`, source, period, location/worldwide scope.
2. Jobs, gaps, curriculum mappings link to source URL or course evidence.
3. Roadmap targets 1 skill, valid step count, positive `llm_estimate` hours, unique advice, 1 capstone `Prove` last, no invented stats/scores.
4. Every URL came from current run search + passed link check.
5. Curriculum wording uses `'Not found in the provided curriculum'`.
6. Explore facts pass `V1-V14` (7.9).

**Retry loop:** Failed output returns to responsible agent with reason for **1 retry**. Still failing -> drop/flag with warning (or `RoadmapScopeError` for roadmaps). Rule-first Python; LLM only for ambiguity.

### 7.8 Reassess and proactive check (F11)

On **Reassess** or new project evidence:
1. Re-run job search for saved target role; flag **new** matching postings.
2. Update skill levels from evidence-linked steps; recalculate gaps.
3. Explain diff vs previous roadmap version (episodic memory).

### 7.9 Career Deep Dive (F14 / Explore)

**Purpose:** Free-text occupation + location -> sourced 5-dimension profile (`D1-D5`, Quick mode MVP; `D6-D7` stretch). Bridges to **Find postings** or **Compare with my profile**. Never generates roadmap or match score. Demo route: `/explore?demo=true` (`Intellectual Property Lawyer, Beijing, China`, 5/5 dimensions).

| ID | Dimension | Content | Preferred sources | MVP |
| --- | --- | --- | --- | --- |
| D1 | Role & specialisations | Core work, main tracks | Professional bodies, regulators | Yes |
| D2 | Entry route & credentials | Degrees, certs, licences | Regulators, professional bodies | Yes |
| D3 | Skills in demand | Required/preferred demand | **Computed** via `analyze_skill_demand` | Yes |
| D4 | Pay | Entry-to-senior ranges by location | Gov labour stats, salary surveys | Yes |
| D5 | Market outlook | Employment trend, AI impact | Gov stats, industry reports | Yes |
| D6 | Employers & sectors | Major hirers | Live postings, industry bodies | Stretch |
| D7 | Career progression | Typical ladder & timelines | Professional bodies | Stretch |

**Flow:** Input (role + location, no CV) -> `normalise_input` (classify occupation/broad/generic/non-career; 1 clarification round w/ <=4 options; refuse non-career w/ 0 search calls) -> bounded-parallel `D1-D5` research over SSE (`explore_max_concurrency=3`) -> Profile page (dimension cards, clickable fact chips, coverage count) -> Bridge to Assessment.

**Principles:** Evidence-first (URL, quote, date, geography required); LLM extracts/writes, Python validates/computes; never mix *Computed by Plotos* vs *Reported by source*; honest `'No verifiable source found'` gaps; conflicting sources shown side-by-side; `ExploreScopeError` if LLM/Tavily unavailable or 0 valid dimensions.

**Source tiers (Python):** Tier 1 (Gov/regulator/official stats -> headlines OK); Tier 2 (Prof body/uni/recognised survey -> headlines OK); Tier 3 (News/recruiter guide -> visible tier label); Tier 4 (Blog/forum/social -> never for stats).

**Validation rules (`V1-V14`):**
- `V1`: `quote` appears in extracted page text after NFKC/lowercase/whitespace normalisation.
- `V2`: Every number in `valueNum` appears in `quote`.
- `V3`: `sourceUrl` from current run's Tavily results.
- `V4`: Tier 4 never used for numeric claims.
- `V5`: `geography` matches request or labelled `'different geography'` & excluded from headline range.
- `V6`: `year` >3y flagged stale; >5y excluded from headline range.
- `V7`: Ranges combine only matching unit/period/seniority/geography; Python computes min/max; no unstated currency conversion.
- `V8`: Conflicting values shown together w/ sources.
- `V9`: Confidence: High (>=2 independent Tier 1-2 agreeing/overlapping), Medium (1 Tier 1-2 or >=2 Tier 3), Low (1 Tier 3).
- `V10`: Synthesis sentences cite valid fact IDs (`[F1]`-`[Fn]`) and numbers match cited fact values (`validate_text()` ignores citation indices & handles comma-formatted numbers like `3,000`); 1 retry then drop sentence.
- `V11`: D3 follows 7.3; skills grounded in posting quote.
- `V12`: Empty dimension -> `'No verifiable source found'`.
- `V13`: Generic terms rejected as D3 skills/credentials.
- `V14`: Pipeline credentials must come from validated D2 facts.

**API:**
- `POST /api/explore`: `{ query, location, specialization?, mode: "quick" }` -> `202 { exploreId, runToken }`, `200 { status: "needs_clarification", options }`, `422` non-career, `429` rate limit.
- `GET /api/explore/{id}/events`: Auth SSE (`X-Explore-Token`): `plan`, `dimension_started`, `dimension_done`, `validation`, `done`, `error`.
- `GET /api/explore/{id}`: Validated profile, dimensions, citations, ranges, coverage, warnings.
- `POST /api/explore/{id}/deepen`: Stretch `{ dimension }`.

**Limits & cache:** Quick caps: <=8 searches & <=3 extractions per D1/D2/D4/D5; D3 cap 20 postings (reuses F4 cache if present); 7d cache in `PLOTOS_RUNTIME_DATA_DIR/explore`; per-IP/token rate limit (`30/min`). Pay/licensing carries `'Informational. Check licensing and pay information with the official body.'`.

## 8. Multi-Agent Architecture

Agents used only where reasoning adds value; all math in Python.

### 8.1 Agents, personas and tools

| Agent | Role | Persona | Main tools |
| --- | --- | --- | --- |
| **Orchestrator** | Fixed LangGraph workflow (`8.5`, `8.6`), routes Full Assessment / Curriculum-Only / Reassess / Explore, merges results, handles errors | Code coordinator (not LLM) | Graph nodes, conditional edges, SSE emitter |
| **Market Intelligence** | Live job discovery, requirement extraction/normalisation, deduplication, matching, demand; Explore research & fact extraction | Careful researcher; reports sources + uncertainty | SerpApi Google Jobs, Tavily Search/Extract, `extract_job_requirements`, `deduplicate_job_listings`, `calculate_job_match`, `analyze_skill_demand`, `plan_research`, `extract_facts` |
| **Profile Analyst** | Lean CV & curriculum PDF parsing (`pypdf` + DeepSeek JSON), semantic requirement-to-course mapping | Precise, cautious; labels evidence + confidence | `parse_cv`, `parse_curriculum`, `map_requirements_to_courses`, `classify_coverage` |
| **Career Coach** | Gap explanation, on-demand per-skill roadmap, LLM hour estimates, advice, link selection, Explore grounded synthesis | Practical, supportive; labels estimates honestly | `compute_gap_priority`, Tavily link search, `check_link`, `update_progress` |
| **Evidence Validator** | Audits outputs, triggers 1 retry, blocks ungrounded claims/URLs | Sceptical reviewer | `check_sample_size`, `validate_job_posting`, `check_link`, `validate_facts`, `validate_text` |

### 8.1a Implementation with LangChain and LangGraph

- **Orchestrator:** Code-defined LangGraph graph (0 LLM calls for routing).
- **LLM layer:** DeepSeek (`deepseek-flash`, OpenAI-compatible native JSON mode, `llm_thinking_enabled=False`, KV-cache prefix) + LangChain/LangGraph nodes. `llm_agent_notes=False` by default to keep Step 3 fast.
- **Validator:** Rule-first Python; LLM called only on ambiguity. Conditional retry edge gives 1 retry max.
- **Streaming:** Node events forwarded over FastAPI SSE; `_persist_event()` retries transient SQLite locks non-fatally.

### 8.2 Memory

- **Short-term:** LangGraph state/checkpointer for active run, confirmed profile, selected job.
- **Long-term:** SQLite/PostgreSQL tables (Sec 11) for profiles, skills, courses, jobs, gaps, saved roadmaps, explore runs.
- **Episodic:** Prior saved roadmap versions & Reassess history (`episodic_memory_limit=50`).

### 8.3 Deterministic tools (Python)

`parse_cv`, `parse_curriculum`, `classify_coverage(mapping, current_year)`, `extract_job_requirements`, `normalize_skills`, `deduplicate_job_listings`, `calculate_job_match`, `rank_job_matches`, `analyze_skill_demand`, `compute_gap_priority`, `check_sample_size`, `validate_job_posting`, `check_link`, `update_progress`, `classify_source_tier`, `compute_fact_range`, `compute_fact_confidence`, `validate_facts`, `validate_text`.

### 8.4 Autonomy and human oversight

- Agents execute retrieval, extraction, mapping, and validation autonomously within graph bounds.
- Step 2 Confirmation Gate pauses for user edit/confirmation of extracted skills & courses before scoring.
- Never auto-applies or contacts employers; user owns all career decisions.

### 8.5 Workflow (assessment: Find Job & Check Curriculum)

1. **Step 1 Intake:** User picks mode (**Find Job** = CV + optional curriculum; **Check Curriculum** = curriculum only), uploads PDF(s), sets study status/year. Profile Analyst extracts via `pypdf` + lean DeepSeek JSON.
2. **Step 2 Confirm:** User edits/confirms extracted skills/experience (Find Job) and/or courses (both modes).
3. **Step 3 Search & Rank:** User enters target role + location. Market Intelligence fetches live postings (SerpApi primary, Tavily fallback, 6h cache), extracts/normalises requirements, deduplicates. Python computes match % (Find Job) or `curriculum coverage %` (Check Curriculum) + Market Snapshot. *Check Curriculum stops cleanly here.*
4. **Step 4 Gaps (Find Job):** User selects job -> Profile Analyst computes personal gaps + curriculum coverage; Validator audits (1 retry max).
5. **Step 5 Roadmap (Find Job):** User clicks **Show roadmap** on 1 gap -> Career Coach builds sequential `Learn`/`Build`/`Prove` steps + Tavily links + LLM hour estimates -> Validator checks -> user saves or discards draft.

### 8.6 Workflow (explore, F14)

1. `normalise_input` (LLM structured output): classify role, return canonical title + <=4 clarification options if ambiguous (refuse non-career w/ 0 search).
2. Bounded-parallel `D1-D5` (`explore_max_concurrency=3`): `plan_research` -> Tavily Search (7d cache) + Extract -> `extract_facts` (untrusted page text) -> `compute_demand` (D3 Python `analyze_skill_demand`).
3. `validate_facts` (Validator rules `V1-V14`, 1 retry then drop/flag).
4. `synthesise` (Career Coach, grounded facts only) -> `validate_text` (`V10` citation + number check, 1 retry then drop sentence).
5. `finish` (Orchestrator): persist run, emit `done` (or `ExploreScopeError` if 0 valid dimensions).

## 9. Tech Stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite 6 + Tailwind CSS v4. Typed API client + SSE; zero agent logic in browser. |
| Backend | Python 3.10+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, `pypdf`. Explicit CORS + rate limiting (`30/min`). |
| Agent framework | **LangChain** + **LangGraph** (workflow graphs, retry edges, bounded parallel fanout, SSE streaming). |
| Model | **DeepSeek API (`deepseek-flash`)** default (`llm_thinking_enabled=False`, KV-cache prefix, native JSON mode); supports `google_genai`, `openai`, or `none`. Disclose all models/tools. |
| Search | **SerpApi Google Jobs** (primary live jobs, 6h cache); **Tavily Search/Extract** (Explore 7d cache, learning links 12h cache, job fallback). |
| Data | SQLite default (WAL, 30s busy timeout, atomic JSON cost counters) or PostgreSQL (`psycopg`); Pandas for demand calculations. |
| Hosting | **Frontend: Vercel** (`vercel.json`); **Backend: Render Web Service** (`render.yaml`, persistent SQLite disk, single instance). |

**Cost control:** Per-query caches (6h jobs, 7d Explore, 12h links), `deepseek-flash` non-thinking + lean PDF schemas, rule-first Validator, `llm_agent_notes=False`. Conservative RM150 budget cap tracked via `/api/cost` (claim reimbursement w/ receipts by 29 Dec 2026).

## 10. Data and Compliance (PNC Policy)

Strict zero-PNC compliance (no Personal, Non-Public, or Confidential data without prior permission):
- **CVs:** Synthetic or consenting team CVs only; parsed statelessly, never persisted as raw PDFs.
- **Curricula:** Public official syllabi or authorised uploads only; store extracted course metadata only; never infer grades/private records.
- **Job & Explore data:** No standing dataset; permitted APIs only (SerpApi, Tavily), respecting `robots.txt` and terms; no paywalled/login pages; page content treated as untrusted data; 7d Explore cache deletable on request.
- **Disclosure & fairness:** Disclose all models, APIs, tools in slides/proposal. Scores use skills/courses only (no protected attributes).

## 11. Data Model (simplified)

- `users`: `user_id`, `name`, `education`, `study_status`, `current_year`, `graduation_date`, `target_role`, `location_preference`
- `user_skills`: `skill_id`, `user_id`, `skill_name`, `level`, `evidence_type`, `confidence`
- `user_projects`: `project_id`, `user_id`, `name`, `description`, `technologies`, `link`
- `courses`: `course_id`, `user_id`, `name`, `description`, `learning_outcomes`, `year`, `semester`, `source_page`
- `job_listings`: `job_id`, `company`, `title`, `role_family` (open label), `location`, `search_location`, `experience_level`, `description` (up to `4000` chars), `company_logo_url`, `details_json` (`employmentType`, `workMode`, `salaryRange`, `postedAgo`, `jobHighlights`, `applyOptions`), `original_url`, `source`, `date_found`, `posting_date`, `retrieval_status`, `from_saved_run`
- `skill_demand` (per-run): `record_id`, `role_family`, `skill_name`, `listing_count`, `total_listings`, `demand_pct`, `search_date`, `source`
- `job_requirements`: `requirement_id`, `job_id`, `skill_name`, `requirement_type` (`required`/`preferred`)
- `job_matches`: `match_id`, `user_id`, `job_id`, `match_score`, `matched`, `missing`, `unconfirmed`, `ranked_at`
- `curriculum_mappings`: `mapping_id`, `course_id`, `requirement_id`, `coverage_status`, `confidence`, `evidence_excerpt`
- `skill_gaps`: `gap_id`, `user_id`, `job_id`, `skill_name`, `current_level`, `target_level`, `priority`, `reason`
- `roadmaps` & `roadmap_tasks`: `roadmap_id`, `user_id`, `job_id`, `skill_name`, `gap_id`, `prerequisite_gap_id`, `version`, `saved`, `model`, `tag`, `title`, `topic`, `milestone`, `status`, `evidence_link`, `est_duration`, `estimate_source` (`llm_estimate`)
- `learning_links`: `link_id`, `task_id`, `title`, `url`, `provider`, `level`, `cost`, `kind`, `source`, `duration`, `last_checked`, `checked`
- `explore_runs`: `explore_id`, `owner_token_hash`, `query`, `normalized_role`, `specialization`, `location`, `mode`, `status`, `model`, `prompt_version`, `search_calls`, `llm_calls`, `created_at`, `finished_at`
- `explore_facts`: `fact_id`, `explore_id`, `dimension`, `claim`, `value_num`, `value_text`, `unit`, `period`, `seniority`, `year`, `geography`, `source_url`, `source_domain`, `source_tier`, `quote`, `retrieved_at`, `validation_status`, `flags`
- `explore_summaries`: `explore_id`, `dimension`, `text`, `fact_ids`, `confidence`
- `run_events` & `agent_memory`: SSE replay logs + episodic/cost state (`cost_counters.json` atomic file on SQLite).

## 12. Testing and Validation Plan

Supports *Testing and Validation* and *Accuracy and Reliability* rubric criteria.

| Test | Method | Target |
| --- | --- | --- |
| Automated backend unit suite | `pytest` (`test_auth`, `test_tools`, `test_links`, `test_compliance_cost`) | 32 core tests pass (incl. curriculum-only coverage + cost persistence) |
| Frontend build | `tsc -b && vite build` | 0 TypeScript/bundle errors |
| Requirement extraction | Hand-label 30 live postings | F1 >= 85% |
| Match, ranking & curriculum-only | 3 test CVs + curriculum-only PDFs | Exact deterministic scores + expected order |
| Cross-discipline & multi-region | Tech + non-tech roles (AI Eng, Chem Eng, IP Lawyer) across regions | Same pipeline w/ 0 code/taxonomy changes |
| CV & curriculum parsing | 5 CVs + 2 text-based curriculum PDFs | Key sections/courses extracted or flagged |
| Curriculum mapping & study-year | Known-course samples across years/graduates | 4 statuses accurate; future courses never flagged urgent |
| Per-skill roadmap & draft/save | Generate, Discard, Save, duplicate Save (`409`), Regenerate | 1 skill, valid step count, capstone last, `llm_estimate` labels, no template fallback |
| Learning links | Open links + inject 3 fake URLs | 100% load, >=90% relevant, all fake URLs blocked, <=5/step |
| Validator & retry | Inject 5 unsupported claims | 100% caught; retry repairs where possible |
| F14 grounding & conflicts | Inject 10 fabricated quotes/numbers; conflicting pay sources | 10/10 rejected; conflicts shown side-by-side; `V1-V14` enforced |
| F14 edge cases & limits | Ambiguous/non-career input, prompt injection, wrong token, rate limit, disabled LLM/Tavily | 1 clarification round; non-career 422; injection ignored; 401/403/429/`ExploreScopeError` |
| User feedback | 5-8 XMUM students rate usefulness/clarity (1-5) | Avg >= 4; 2-3 documented refinements |

## 13. Rubric and Agent-Guide Alignment

### 13.1 Competition rubric

| Criterion (weight) | Plotos alignment |
| --- | --- |
| Problem Identification & Relevance (20%) | Bounded problem, 3 clear user segments (incl. Year 1-2 & Career Services), student/office validation |
| Innovation & Creativity (20%) | Curriculum-vs-market 3-step mode, evidence-first matching, Validator 1-retry, Explore grounded facts + conflict surfacing |
| Functionality & Technical Implementation (25%) | End-to-end 3-mode prototype, 5-agent LangGraph design, DeepSeek + SerpApi + Tavily, SQLite/cost guardrails, 32+ tests |
| Practical Application & Potential Impact (20%) | Low-cost RM150-safe deployment (Vercel+Render), cross-major & global, institutional curriculum benchmarking |
| Presentation & Demonstration (15%) | Scripted 10-min pitch, live demo (+ `/explore?demo=true` & cached backup), Q&A prep |

### 13.2 Google Cloud 'What is an AI agent?' guide

| Concept | In Plotos |
| --- | --- |
| Reasoning | Requirement extraction, curriculum mapping, gap analysis, grounded synthesis |
| Acting | SerpApi/Tavily search, deterministic Python tools, link checks, on-demand roadmaps |
| Observing | Reads PDFs, live postings, web pages, tool outputs |
| Planning | Orchestrator LangGraph graphs (`8.5`, `8.6`), Coach per-skill sequence, Explore per-dimension queries |
| Collaborating | Orchestrator + 4 specialist agents |
| Self-refining | Validator 1-retry loop; Reassess updates from evidence; episodic roadmap history |
| Persona / Memory / Tools | Defined in `8.1`, `8.2`, `8.3` |
| Model | DeepSeek `deepseek-flash` (swappable via LangChain/OpenAI-compat) |
| Proactive behaviour | Reassess flags new matching postings (F11) |
| Deployment | FastAPI + LangGraph on Render; React/Vite on Vercel (`render.yaml`, `vercel.json`) |

## 14. Success Metrics (for the pitch)

- Valid postings fetched, duplicate rate, working-link share across regions/disciplines
- Cross-discipline coverage with 0 code changes (AI Engineer, Chemical Engineer, IP Lawyer)
- Match/ranking & curriculum-coverage accuracy on reviewed test set
- Requirement extraction F1 (target >= 85%)
- Evidence-linked recommendation share (target 100%)
- Validator error catch rate on injected faults
- Roadmap compliance rate (step count, capstone last, `llm_estimate` labels) + latency (<20s)
- API spend vs RM150 budget cap + student usefulness rating (avg >= 4/5)

## 15. Timeline (2 Dec - 16 Dec 2026)

| Dates | Tasks |
| --- | --- |
| 2-5 Dec | **Done:** Core backend/frontend, DeepSeek `deepseek-flash` migration, SerpApi + universal 3-step country fallback + auto Tavily fallback, full SerpApi metadata plumbing (`company_logo_url`, `details_json`), lean PDF schemas, 2-mode Assessment (incl. 3-step Check Curriculum), `/account` workspace + Capstone Reviewer, distilled `RankedJobsPage` + Overdrive UX (scrollable Market Snapshot, Skill Filter, live What-If Simulator + FLIP re-ranking + `AnimatedScore` + keyboard nav) + slide-over `JobDetailDrawer`, offline `dev:dummy` snapshot mode, parallel Explore `D1-D5` + demo mode, rate limiter, token auth, SQLite lock/cost fixes, 32 unit tests, LaTeX proposal draft. |
| 6-11 Dec | End-to-end live QA across Find Job / Check Curriculum / Explore; deploy Vercel + Render; freeze features by 11 Dec. |
| 12-13 Dec | Run full test matrix, collect 5-8 XMUM student feedback responses, record backup demo video, fix bugs. |
| 14 Dec | Finalise presentation slides, Word/PDF proposal (w/ anonymised screenshots), demo script. |
| 15 Dec | Full rehearsal (10-min pitch + 5-min Q&A). |
| **16 Dec** | **Submit** (no edits allowed after submission). |

**Cut order if schedule slips:** F14 stretch (`D6-D7`) first -> F11 Reassess -> extra visual polish. Core 3-mode flow + live search stay intact.

## 16. Pitch Outline (10 minutes)

1. Problem & target users (1 min) — universal across majors/regions
2. Why job boards & generic chatbots fail (1 min)
3. Plotos solution & 5-agent architecture (2 min)
4. Live demo (4 min): Explore demo/live -> Check Curriculum (3-step) or Find Job (5-step: CV + curriculum -> ranked jobs -> gaps -> roadmap + links -> Validator evidence)
5. Test results, cost efficiency (<RM150), limitations (1 min)
6. Feasibility, XMUM impact, future work (1 min)

Prep Q&A: data legality/PNC, skill accuracy, why 5 agents, DeepSeek cost & caching, curriculum mapping accuracy, differentiation vs LinkedIn/ChatGPT.

## 17. Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Live search access/terms | Permitted APIs only (SerpApi, Tavily); respect `robots.txt`; 6h cache + last-run fallback |
| Cross-discipline skill vocabulary | Shared normalisation + Step 2 user confirmation + low-confidence labels |
| Sparse/small sample | User-selected region/worldwide; show `N` + date; warn `N < 30`; never claim market-wide |
| Expired/duplicate postings | Canonical dedup, link validation, status labels |
| CV keywords overstate skill | Evidence-type labels, Step 2 confirmation, low default confidence |
| Broad course titles / future courses | Semantic mapping on descriptions/outcomes; `Unclear` label; separate `Scheduled later` via `current_year` |
| Hallucinated URLs/facts/estimates | Live Tavily URLs only; `V1-V14` grounding; `llm_estimate` labels; `RoadmapScopeError` (no template fallback) |
| SQLite lock during concurrent runs | Atomic JSON cost file on SQLite; 4x retry + non-fatal fallback on `run_events` |
| API cost overrun / anonymous abuse | DeepSeek `deepseek-flash` non-thinking, lean schemas, 6h/7d/12h caches, `30/min` rate limit, RM150 tracker |
| Live demo failure | Cached queries, `/explore?demo=true`, last-run fallback, recorded backup video; verify LLM key before demo |

## 18. Future Work

Scheduled Early Warning (F13), longitudinal historical trends (F12), multilingual support (BM, Mandarin), institutional LMS/catalogue integration (w/ permission), scanned/OCR curriculum support, assessment-verified skills, granular DeepSeek `prompt_cache_hit_tokens` telemetry in `/api/cost`, Explore Deep mode (`D6-D7` + occupation comparison).
