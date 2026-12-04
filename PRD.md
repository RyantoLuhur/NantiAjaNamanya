# CareerRadar AI - Product Requirements Document

**Version:** 5.6 (F14 Career Deep Dive added; consistency fixes; 5.5 implementation baseline retained) | **Competition:** XMUM AI Agent Innovation Competition 2026 | **Submission deadline:** 16 Dec 2026 | **Final:** 20 Dec 2026

### 5.5 implementation baseline (3 Dec 2026)

This PRD retains the product requirements below while distinguishing shipped code from remaining work. The repository has a React + TypeScript + Vite frontend and FastAPI backend. The `/live` flow uploads PDFs, edits and confirms profile/course data, starts an assessment, consumes SSE, reads ranked jobs/gaps, and creates/saves/updates a skill roadmap through `/api`. The older sample flow still uses browser-local demo data. The `/live` flow has a passing production build, but the full browser-to-backend flow still needs an environment with working local sockets and configured live services for end-to-end verification.

| Area | Current codebase status |
| --- | --- |
| Frontend | React 19, TypeScript, Vite 6; local sample routes plus `/live`; `/live` uses a typed API client and authenticated fetch-based SSE. `VITE_API_URL` selects the deployed backend; Vite proxies `/api` to localhost:8000 in development. |
| Backend | FastAPI + Pydantic v2 + SQLAlchemy 2; capability tokens protect user-owned profiles, runs, jobs and roadmaps when `CAREERRADAR_ENVIRONMENT=production`. CORS credentials are disabled and methods/headers are explicit. |
| Assessment | Fixed LangGraph flow with rule-first validation, stage-targeted one-time retry, deterministic Python scoring, explicit no-key fallback and optional LLM. Default LLM provider is `none`; the demo and roadmap generation require an active LLM key and model (there is no template fallback). |
| Data | SQLite by default with WAL and a 30-second busy timeout; PostgreSQL URL support has the `psycopg` driver dependency. Alembic owns fresh schema creation; pre-Alembic databases are stamped and receive additive compatibility updates. Render provisions SQLite on a persistent disk for one backend instance. |
| Runtime state | Active task/SSE registry and short-term LangGraph checkpoints are process-local and cleaned after runs; episodic memory has per-user retention. Search/link caches and last-run JSON use `CAREERRADAR_RUNTIME_DATA_DIR`. Run events are persisted for replay. Startup marks interrupted runs failed; deployment remains single-instance until shared coordination is added. |
| Automated backend tests | Backend and frontend validation results are recorded with the current changes; see the implementation handoff for commands and any environment limits. |
| Hosting decision | **Frontend: Vercel. Backend: Render Web Service.** `vercel.json` builds/publishes the SPA; `render.yaml` starts FastAPI with a persistent SQLite disk. Set Vercel `VITE_API_URL` to the Render service origin and Render `CAREERRADAR_CORS_ORIGINS` to the deployed Vercel origin. Provider API keys are environment variables. |
| Security and operations | Anonymous capability tokens are hashed in the database; the raw token is returned once and stored in the browser session. Upload parsing is stateless and uploaded PDFs are not persisted. Cost counters remain process-local; use one Render instance. |

The implementation baseline is descriptive. Product requirements that are not implemented or integrated remain requirements; they must not be presented as completed functionality.

## 1. What Changed in v5.0

v5.0 keeps the v4.0 vision (live job matching plus CV and curriculum analysis) but makes it buildable in the 14 days left. It also closes four gaps found when comparing v4.0 with Google Cloud's 'What is an AI agent?' guide.

| Area | v4.0 | v5.0 |
| --- | --- | --- |
| Curriculum agent | Separate Curriculum Analysis Agent | Merged into one **Profile Analyst Agent** with two modes: CV only, or CV + curriculum |
| Agent definition | Roles only | Persona, tools and memory defined per agent (Section 8) |
| Proactive behaviour | None (Early Warning was Future Work) | Reassess re-searches jobs and flags new matching postings (F11) |
| Self-correction | Validator removes or flags failures | Validator sends a failed output back for one retry before removing it |
| Data paths | Live search and dataset treated equally | Live postings come from permitted search/API sources. The app does not collect or maintain a standing job dataset; this repository does include a small 19-row seeded fixture strictly for offline demo fallback. It is always disclosed as a static sample, never as a current/verified listing. Last successful search results are separately cached per query/run. |
| Role families | 3 | Open and user-defined; the demo seeds AI/ML Engineer, Data Analyst and at least one non-tech family |
| Market scope | Malaysia-only | International; the user chooses a country, city, region or worldwide/remote |
| Source policy | JobStreet and a small allowlist | LinkedIn and Glassdoor are first-class sources alongside JobStreet, Adzuna, Jooble and other permitted sources |
| Career path view | Supporting view | Removed (job ranking already covers it) |
| Learning links | Tiered catalog with 1-3 links per node | Tavily-only web search, up to 5 relevant links per step, no tiers, search cache, link check, Validator |
| Frontend | Next.js | **React + TypeScript (Vite) from the start**, calling the FastAPI backend. No Streamlit prototype stage |
| Errors fixed | 'Four problems' listed five; '4-agent' vs 5 agents; broken section reference | Corrected |

**v5.2 change:** the agent framework is **LangChain with LangGraph** instead of Google ADK. The five roles, tools, memory, validation and workflow are unchanged. The Orchestrator is a LangGraph workflow graph rather than an LLM agent, which lowers cost and makes runs repeatable. Only the implementation layer (Sections 8.1, 8.2, 9 and 13.2) is updated.

**v5.3 change:** scope is universal by default. CareerRadar AI is **not tied to Malaysia, not tied to one discipline, and not tied to a fixed pair of role families**. Job discovery is international with a user-selectable location or worldwide/remote preference, and **LinkedIn and Glassdoor are included** as discovery sources alongside JobStreet, Adzuna, Jooble and other sources that permit access under their terms.

**v5.4 change:** the roadmap is now generated **per selected skill gap, on demand**. In the Gap view the user clicks **Show roadmap** next to one skill, moves to the Roadmap tab, and the Career Coach (LLM) writes that skill's learning sequence. The LLM also produces the **hour estimates**, labelled as estimates. Match scores, percentages, demand, ranking and gap priority remain Python-computed. Generation is a draft: the user chooses whether to save it to the database.

**v5.6 change:** adds **F14 Career Deep Dive** (7.9). The user types an occupation and gets a sourced profile: what the role is, how to enter it, pay, outlook, and skill demand computed from live postings. It is an optional entry path into the core flow and never generates a roadmap or a match score. Tavily Search and Extract are its only provider; every fact carries a quote, source, year and geography; statistics reported by outside sources are quoted and never computed by the LLM. This release also fixes stale text: the SQL roadmap example now uses sequential Learn/Build/Prove steps, the Section 1 learning-links row is repaired, the deployment and migration statements match the 5.5 baseline, the Year 1-4 limit is removed, and "tasks" in the progress-marking text became "steps".

## 2. Product Summary

CareerRadar AI is a universal multi-agent career intelligence assistant designed for university students and fresh graduates across **all academic majors and all geographies**. The system is role-agnostic: the user may target an internship or entry-level role in any discipline, in any country or worldwide/remote. It finds relevant live postings, ranks them by profile-to-requirement match, shows which skills the user has, lacks or cannot yet prove, and, when a curriculum is given, shows which job skills appear in completed, current or future courses. From the gap list, the user opens an **on-demand roadmap for one selected skill**, generated by the Career Coach, and marks progress as they learn. Users who do not yet know their target can first explore an occupation (F14 Career Deep Dive) and then continue into the same flow.

**Tagline:** Understand the market. Identify your gaps. Build your future.

**Theme fit:** Education, Teaching & Research Support; Information Management & Retrieval.

## 3. Problem Statement

Students preparing for internships and first jobs face five connected problems:

1. **They do not know what employers actually ask for.** Skill lists in job ads are scattered and inconsistent.
2. **They do not know where they stand.** A CV lists keywords but does not show real proficiency.
3. **They do not know what to learn first.** Without prioritisation, they study tools that are rarely required.
4. **The curriculum-to-industry gap is unclear.** Students cannot tell which requested skills their programme covers, which are scheduled for later years, and which need independent learning.
5. **Generic AI advice is not traceable.** Chatbots give confident career advice with no evidence or sample size behind it.

**Problem boundary:** CareerRadar AI is universal across all majors and regions. The competition demo seeds a small set of validation personas and role families (e.g. software/AI, data, business, health, education) so the end-to-end flow can be shown quickly, but the pipeline accepts **any target role** in **any location**. Curriculum analysis applies to the job requirements of the selected job, so the same logic works for any discipline.

**Validation plan (before 16 Dec):** Speak with XMUM Career Services Office (careerservices@xmu.edu.my) and 5-10 students to confirm the pain points. Record 3-5 short findings for the slides.

## 4. Target Users

**Primary:** University students and fresh graduates worldwide across **all academic majors**, preparing for internships and entry-level roles in any industry. The user chooses a target role and a location preference (country, city, region or worldwide/remote); no discipline or market is privileged by the product.

**Example validation personas (not an exhaustive list):** a third-year computer science student targeting a junior AI role; a business student targeting a marketing or business analyst internship; a health sciences graduate targeting a clinical or public-health entry role; a design student targeting a junior UX role. Each follows the same CV -> live postings -> gaps -> roadmap flow.

**Secondary:** Fresh graduates across any discipline exploring entry-level roles and career transitions.

## 5. Differentiation

Job boards list vacancies but do not explain how well a role fits a student. General chatbots give unsupported advice. CareerRadar AI is different in four ways:

1. **Job-first matching:** finds real postings and ranks each one against the user's confirmed profile.
2. **Curriculum-to-industry gap analysis:** separates skills covered by completed or current courses, scheduled for later years, not found in the provided curriculum, or unclear.
3. **Evidence-first:** every job, statistic and gap links to its source, with sample size and retrieval date.
4. **Deterministic scores with explicit estimate labels:** match scores, percentages, demand, ranking and gap priority are computed in Python, and a Validator agent checks claims before display. Roadmap hour estimates are generated by the LLM and are always labelled as estimates, never as measured or guaranteed durations.

## 6. MVP Scope

### 6.1 Core flow (must work end-to-end)

Upload CV -> choose study status (and optional curriculum) -> confirm extracted profile -> get ranked job postings -> select a job -> see skill gaps (with curriculum coverage if provided) -> choose one gap and open its roadmap -> mark progress.

**Optional entry path (F14):** Explore an occupation -> review the sourced profile -> Find postings for this role, or upload a CV and Compare with my profile. The path joins the core flow at the target-role step and never generates a roadmap itself.

### 6.2 Features

| # | Feature | Priority | Notes |
| --- | --- | --- | --- |
| F1 | Profile and CV upload (PDF) | Must | CV required. Extracted skills, education, projects and experience are reviewable and editable |
| F2 | Academic context and optional curriculum upload | Must | Ask: currently studying or graduated. If studying, ask current year. Curriculum is optional (text-based PDF) and shown as an editable course table before analysis |
| F3 | Profile Analyst (CV mode and CV + curriculum mode) | Must | Skill levels with evidence type; requirement-to-course mapping with four coverage statuses |
| F4 | Job discovery | Must | Live web search across **international, permitted sources including LinkedIn and Glassdoor** (plus JobStreet, Adzuna, Jooble and others). Location is user-selected or worldwide/remote. Saved results of the last successful run are shown if search fails during the demo. Show company, title, location, source, date found and original link |
| F5 | Job matching and ranking | Must | Deterministic match score, matched and missing requirements, sorted best first |
| F6 | Market snapshot | Must (minimal) | One skill-demand chart per role, computed from the postings fetched in this run, with N, source and search date |
| F7 | Career Gap Analyzer | Must | Current vs target level for the selected job; High / Medium / Low priority; curriculum status when available |
| F8 | Skill roadmap with advice and learning links | Must | Generated on demand for **one selected gap**: sequential per-skill steps tagged Learn/Build/Prove (None→Intermediate 6-8 steps; Beginner→Intermediate 3-4 steps; bigger gaps get more), each step with a specific topic, one exercise, an hour estimate, unique advice and up to 5 Tavily links; exactly one capstone "publish proof" step tagged Prove as the last step; LLM hour estimates, Save or Discard |
| F9 | Progress tracking | Must (basic) | Mark done, add project link; self-reported vs evidence-linked |
| F10 | Evidence Validator | Must | Evidence panel, confidence label, one retry, flags for weak or stale evidence |
| F11 | Reassess with new-posting check | Should | Re-runs the job search, flags new matching postings and updates the roadmap from completed evidence |
| F12 | Historical trend comparison | Future | Needs saved results from several runs over time |
| F13 | Scheduled Early Warning notifications | Future | Needs continuous collection |
| F14 | Career Deep Dive | Should | User types an occupation and gets a sourced profile (role, entry route and credentials, pay, outlook, skill demand from live postings). Tavily Search and Extract only; every fact has a quote, source, year and geography; no roadmap and no match score. Quick mode is the MVP; Deep mode is stretch. Cut first |

### 6.3 Out of scope

Automatic job applications, recruiter communication, interview simulation, monitoring every job platform (we use search APIs and permitted sources, not exhaustive crawling), building or storing a standing job dataset, automated skill verification, scanned or handwritten curricula, and any claim that a skill is definitely not taught based only on a course title.

## 7. Functional Requirements

### 7.1 Profile, CV and academic context

- CV upload is **required** (PDF, max 5 MB). Extract skills, education, projects, experience and target roles.
- Each skill has an **evidence type**: *CV mention*, *project evidence*, *self-assessed* or *assessment-verified* (future). A CV-only skill defaults to low confidence until the user confirms it or links a project.
- The user can edit, add or delete any extracted item before analysis.
- Ask whether the user is **currently studying** or **graduated**. Ask for the current year (Year 1 up to the programme length) only for current students.
- Without a curriculum, the system continues with CV-to-job analysis. It never fabricates curriculum coverage.

### 7.2 Profile Analyst: CV and curriculum analysis

One agent, two modes.

| Mode | Input | Output |
| --- | --- | --- |
| CV only | CV | Skills with level and evidence type, experience, and gaps against the selected job |
| CV + curriculum | CV + curriculum + study year | Everything above, plus a coverage status for each job requirement |

**Curriculum handling (MVP limits)**

- Accept a text-based PDF, one or two sample curricula for the demo. Extract course name, description, learning outcomes and year/semester when present.
- Show the extracted courses as an **editable table**. Analysis runs only after the user confirms it.
- The LLM maps each job requirement to courses using descriptions and learning outcomes (semantic matching, not keyword matching alone). Python assigns the status using the course year and the user's current year.

**Coverage statuses**

1. **Covered:** a completed or current course has explicit supporting evidence.
2. **Scheduled for a later year:** a relevant course sits in a later year or semester. It is not a current gap.
3. **Not found in the provided curriculum:** no relevant course evidence was found.
4. **Unclear:** the course title is too broad, details are missing, or mapping confidence is low.

**Rules**

- Say **'not found in the provided curriculum'**, never 'the university does not teach this'.
- Each mapping shows the requirement, the matched course, year/semester, a short explanation and a confidence label.
- A listed course does not prove mastery. CV or project evidence stays separate and the user confirms the level.
- Without a curriculum, hide coverage statuses and show the standard gap analysis.

### 7.3 Job discovery and market statistics

**Job discovery (personalised)**

- **Single path:** no standing job dataset or snapshot is collected. A small seeded fixture is shipped only for offline demo fallback and is disclosed as static sample data. After the profile is confirmed, the Market Intelligence Agent runs live web search for entry-level and internship postings **worldwide or in the user's chosen location** from sources that allow access under their terms. Sources include **LinkedIn, Glassdoor, JobStreet, Adzuna, Jooble and other permitted job boards/company career pages**. Where a source restricts automated access, the system uses its official API, partner feed or search-engine result and opens only pages permitted by its terms and robots.txt. It opens the original posting where accessible and extracts the requirements. A search snippet alone is not a job description.
- The user can choose a country, city, region, **worldwide**, or **remote** preference. No country is the default market.
- Store title, company, location, experience level, description or excerpt, original URL, source, date found, posting date if known, and validation status.
- Deduplicate by canonical URL, or by company + title + location. Flag inaccessible, expired or unverifiable postings. Do not present them as confirmed vacancies.
- Postings fetched in a run are a sample of the market, not the whole market. Show when the search was run.
- **Demo fallback:** if live search fails, show the saved results of the last successful run, labelled with retrieval date, provider and scope. With no saved run, show the seeded fixture only for its explicit role families and label it static sample data. For an unmatched custom role, return a clear empty result; do not relabel another role's sample as a match.

**Market statistics (computed from the postings fetched in this run)**

- No stored dataset is accessed. After the postings are fetched, extracted and deduplicated, Python computes the statistics directly from them.
- Skill demand = postings mentioning the skill / total valid postings fetched for the role (Pandas). Skills are normalised and tagged required or preferred.
- Every statistic shows **N, source and search date**, with the note 'based on the postings found in this search'. If N is below 30, show a 'Low sample size' warning. If no valid postings were fetched, omit the statistic and say why.

### 7.4 Job matching and ranking

- Python calculates a match score per posting from required skills, preferred skills, confirmed levels and any stated experience or education requirement.
- Rank postings from best to worst. Each result shows company, title, location, source, date found, original link, score, matched requirements and missing or unconfirmed requirements.
- Distinguish a **missing** skill from a skill whose evidence is **not yet confirmed**.
- Label every score: **profile-to-requirement match, not hiring probability.**
- The user inspects a job and selects it as the target for gap analysis and roadmap.

### 7.5 Career Gap Analyzer

- For the selected job, list each skill with current level, target level, gap size and priority. With a curriculum, add the coverage status from 7.2.
- **Priority** = demand frequency x required-weight x gap size, with a small adjustment for prerequisite order. Thresholds give High / Medium / Low. If no valid demand figure exists, use the job's own required/preferred flag and say so.
- Show why: for example 'appears in 78% of 41 Junior Data Analyst postings (live search, worldwide, 3 Dec 2026)'.
- Skills in a later-year course are listed separately as 'coming in your curriculum', not as urgent gaps.

### 7.6 Skill roadmap, advice and learning links

The roadmap is a user-controlled, evidence-linked plan for **one selected skill gap**, not for every gap at once. It is shown in the Roadmap tab as a **roadmap list** of sequential steps and a **learning map** (clickable nodes). Clicking any step or node opens one modal with the advice, the marking control and checked learning links.

**Trigger and scope**

- In the Gap view (7.5), every actionable gap has a **Show roadmap** action.
- Clicking it selects that one skill, switches to the Roadmap tab, and asks the Career Coach to generate a roadmap for that skill only.
- One generation never mixes skills. Other gaps stay in the Gap view and can have their own roadmap generated later.
- Skills listed in 7.5 as 'coming in your curriculum' are not offered for roadmap generation; they stay muted.
- No roadmap is generated automatically for all gaps, and the Roadmap tab always names the job and the selected skill.

- **Inputs:** the selected job, the selected gap (skill, current and target level, priority, demand evidence with N/source/date, curriculum status) and, optionally, the hours the user can study per week and a target date. If these are left blank, the roadmap shows estimated durations only and makes no time-fit claim.

**What the LLM generates**

- A sequential ordered list of steps for the selected skill, tagged **Learn**, **Build** or **Prove**. Step count adapts to the level gap: **None → Intermediate is 6-8 steps**, **Beginner → Intermediate is 3-4 steps**; bigger gaps get more steps, smaller gaps get fewer.
- Every step needs a **specific topic**, **one exercise**, an **hour estimate** and **unique advice** (advice is never copied between steps). Generic skill names (research, communication, analysis, management, leadership) are not accepted as topics.
- Exactly **one capstone step** (tag `Prove`, `is_capstone` true) is required and it must be the **last step**. Its topic is publishing proof of the skill (a public artifact linked from the CV) and its milestone is the published evidence.
- Hour estimates are generated by the LLM and labelled **estimated**. They are planning estimates, not measured learning time or a guarantee. Python only sums the LLM estimates for the displayed total and never rewrites them.
- Up to 5 checked learning links per step (title, provider, source, level, free or paid, duration for videos when available, date checked). Links come from **Tavily only**. There is no tier system and no tier badge.

**Generation contract and validation**

- The LLM returns a structured schema: one skill, a sequential list of steps (title, tag Learn/Build/Prove, topic, exercise, milestone, advice, estimated hours, link candidates, is_capstone), and an overview. It may choose the teaching sequence and wording for that one skill.
- Step count adapts to the level gap: None → Intermediate 6-8 steps; Beginner → Intermediate 3-4 steps; bigger gaps get more, smaller gaps get fewer.
- The Validator checks: exactly one target skill (not generic), correct step count for the gap, every step has a topic, one exercise, an hour estimate and unique advice (duplicate advice across steps is rejected), exactly one capstone step tagged Prove and it is the last step, hour estimates are present and positive, no invented job titles or demand statistics, and every link came from this run's Tavily search results.
- **LLM output only — no deterministic template fallback.** If the Coach output fails validation or the LLM is unavailable, generation raises `RoadmapScopeError` and no roadmap is displayed. The LLM key and model must be active for the demo so LLM output (not a fallback) is shown.
- Match scores, percentages, demand, ranking and gap priority remain Python-computed. Hour estimates are the explicit exception in this PRD and are always labelled as LLM estimates.

**Saving the draft**

- Generation is a draft: it does not write the database.
- The user chooses **Save to my roadmap** or **Discard**.
- Saving creates or updates one roadmap for `user + job + skill`. Saving the same skill again asks before replacing the saved version.
- Regenerating an unsaved draft replaces it. Regenerating a saved roadmap keeps the old version until the user confirms replacement.

#### Frontend/backend integration status

The `/live` route now calls these backend contracts, including draft generation, save/replace, task marking, project links/notes and Find more. The older `/upload`, `/confirm`, `/jobs` and `/gaps` sample routes remain local demo UI. The following numbered items describe the intended behavior and remaining detail checks for the live flow.

1. **Gap action.** In the Gap view, add a **Show roadmap** button to every actionable gap card (`learn`, `unclear`, `prove`). Do not add it to `scheduled` gaps; keep those muted. Clicking it selects that one skill and navigates to the Roadmap tab/route.
2. **Route.** Add a refresh-safe route `/roadmap?jobId=<jobId>&skill=<skill>`. The page must name the job and the selected skill, and must not generate a roadmap for all gaps.
3. **Generate on entry.** Call `POST /api/jobs/{jobId}/roadmap` with `{ "skillName": "<skill>", "hoursPerWeek": <optional>, "targetDate": <optional> }`. This returns a draft and writes nothing to the database. Show a loading state while it runs.
4. **Draft display.** Render exactly one skill and its sequential steps. Each step shows tag (Learn/Build/Prove), title, topic, exercise, advice, milestone, estimated hours and up to 5 checked links (source and duration shown, no tier badge) or a suggested search. Show the Python-computed priority, demand citation, current level, target level and curriculum status.
5. **Estimate labelling.** Label every hour figure as an **LLM estimate** when `estimateSource` is `llm_estimate`. Never present an estimate as measured time.
6. **Save.** Add **Save to my roadmap**, which calls `POST /api/jobs/{jobId}/roadmap/save` with the displayed draft and `replace: false`. If the API returns `409`, show a confirmation asking whether to replace the saved roadmap; only then call the same endpoint with `replace: true`. On success, show the saved state.
7. **Discard.** Add **Discard**, which clears the draft and returns to the Gap view. Discard makes no API call and writes nothing.
8. **Regenerate.** Add **Regenerate**, which calls the generate endpoint again for the same skill. It replaces only the on-screen draft; a saved roadmap is not replaced until the user confirms via Save.
9. **Saved roadmap.** `GET /api/jobs/{jobId}/roadmap?skill=<skill>` returns the saved roadmap for that `user + job + skill`, or `404`. Use it to show a previously saved roadmap without regenerating it.
10. **No fallback.** If the Coach output fails validation or the LLM is unavailable, generation raises `RoadmapScopeError` and no roadmap is displayed. There is no template fallback.

The frontend must not compute or rewrite scores, demand, priority, levels or hour estimates; it only displays the API result.

#### Roadmap structure

- Sequential per-skill steps moving from Learn to Build to Prove. Step count adapts to the gap: None → Intermediate 6-8 steps; Beginner → Intermediate 3-4 steps. Each step has a tag (Learn/Build/Prove), a specific topic, one exercise, an hour estimate, unique advice and up to 5 checked links.
- **Capstone step:** exactly one step is tagged `Prove` with `is_capstone` true and it must be the **last step**. Its topic is publishing proof of the skill (a public artifact linked from the CV) and its milestone is the published evidence.
- **Prerequisite topics inside the skill.** The LLM orders foundations before dependent topics (for example joins before window functions). If a prerequisite is another gap skill, the roadmap links to that gap instead of silently adding it.
- Each step shows: title, topic, type (*prerequisite topic* or *target skill*), tag, current level -> target level, priority, curriculum status when available, exercise, estimated time, milestone, advice and status. A step milestone is a small deliverable or self-check the user does, not a graded test.
- Step status: *not started*, *in progress*, *completed (self-reported)*, *completed (evidence linked)*.
- Every step ends with a **unique advice note** (never copied between steps) and **up to 5 learning links** (title, provider, source, level, free or paid, duration for videos when available, date checked). Fewer are shown when fewer relevant links exist; no tier badge is displayed.

#### Mark what you already know

After the roadmap is generated, the user goes through it and marks steps one by one. No quiz or test is used.

- Every step has a control: **I already know this**, **Not sure**, or **I need to study this** (the default). The same control appears in the node modal.
- Steps marked 'already known' are collapsed and skipped. Python re-sums the remaining LLM hour estimates immediately; it does not invent new estimates.
- An 'already known' marking is labelled **self-reported** (evidence type *self-assessed*). The system does not verify it and does not claim the user has mastered the skill. The user can add a project link to turn it into evidence-linked progress (F9).
- A self-reported marking changes the roadmap only. It does not change the match score or the job ranking. Only evidence-linked progress feeds Reassess (7.8).
- If the user marks a dependent skill 'I need to study this' while its prerequisite is marked 'already known', the Career Coach suggests re-checking that prerequisite.
- The user can undo any marking and add a one-line note to a step.

#### Time fit and re-plan

- If hours per week or a target date were given and the roadmap is too long, the Career Coach compares the summed LLM estimates with the available capacity, says so, and proposes which steps to prioritise and which to postpone. It never pretends everything fits or that the estimate is exact.
- When markings change or a step is marked done, Python re-sums the remaining estimates and the Coach shows a short note on what changed compared with the previous roadmap version (episodic memory, 8.2). Re-running the job search is not part of this; that is Reassess (7.8).

#### Learning map and node modal

- **Learning map:** nodes are grouped by step topic for the selected skill. Prerequisite topics connect to the topics that depend on them. Node colour shows the marking: needs study, not sure or already known (self-reported); evidence-linked completion has its own marker. The same items also appear in the roadmap list.
- **Opening the modal:** click a node or a roadmap item. The modal contains:
  1. the node name, its type (prerequisite or target skill) and its step topic;
  2. why it matters: current -> target level, priority, the demand evidence with N, source and search date, and the curriculum status when available;
  3. the advice note (2-3 sentences) written by the Career Coach for that step;
  4. the marking control and an 'add project link' action, so the user can update the plan without leaving the modal;
  5. the learning links.
- **Where the text comes from:** no extra model call is needed. The advice note is the one the Coach already wrote for the step, and the Validator checks that every statistic in it shows N, source and period.
- **Links in the modal:** a single ranked list of at most 5 relevant links per step topic, with no tier badge. The list comes from Tavily web results only. Each card shows title, provider, source ('Tavily' or 'Web search'), type icon (video, article, documentation, practice), level, free or paid, duration for videos when available, date checked and an 'Open' button that opens in a new tab.
- A 'Find more' button asks the Coach for other options. It is limited to one refresh per node to control cost, and the new links go through the same search, ranking and checks.
- **Modal states:** loading, results, 'No verified resource found' with a suggested search phrase, and error. The advice note and the marking control stay visible even when no link is found. The modal never shows an unchecked link.
- Links are prepared when a node is first opened, then cached per query. The first node may be prepared in the background after the roadmap is built; later nodes reuse the cache.
- **Keyboard support:** Esc closes the modal, and focus stays inside it while it is open.

**Example (Junior Data Analyst, selected skill: SQL, Beginner to Intermediate, so 4 steps)**

> Step 1 · Learn (estimated 4 hours): SELECT, WHERE and JOIN across two tables. Exercise: write 10 queries against a sample sales table. Advice: JOINs are the first thing most analyst postings test, so be comfortable with inner and left joins before anything else.
>
> Step 2 · Learn (estimated 6 hours): GROUP BY, HAVING and window functions. Exercise: weekly revenue by region with a running total. Advice: window functions are what separates Beginner from Intermediate here, so practise ranking and running totals specifically.
>
> Step 3 · Build (estimated 8 hours): a small sales dashboard backed by your own queries. Exercise: three queries that answer three business questions. Advice: choose questions a hiring manager would ask, so the project reads as evidence for this role.
>
> Step 4 · Prove (estimated 2 hours, capstone, last step): publish the project and link it from the CV. Milestone: a public page or repository with a README. Advice: write the README for a reader who has 30 seconds, and link it in the CV bullet for this skill.
>
> Overview: SQL appears in 88% of the 41 Data Analyst postings found in this run (live search, 3 Dec 2026). You are at Beginner against an Intermediate target. The hour figures are LLM estimates, not measured learning time.

**How links are found**

1. Python builds one search phrase from the selected skill, the step topic and the user's level. It searches the web through **Tavily only**. It never scrapes a search-results page.
2. Python deduplicates the candidates, filters malformed and irrelevant URLs, and ranks the rest by keyword relevance, provider reputation and a small penalty for clickbait or paywalled results. There is **no tier system and no tier badge**. Without a Tavily key (`link_search_api_key` or `search_api_key`) no links are returned and the step shows "No verified resource found" with a suggested search phrase.
3. It keeps up to 5 relevant links per step, mixing result types when available. If fewer than 5 relevant links exist, it shows fewer; it never forces a poor link or invents a URL. Free sources are preferred, and a paywalled resource is never the only option.
4. The Python tool `check_link(url)` opens each link when live checking is enabled and checks that it loads. Failed links are dropped. With live checking disabled, links still carry a date checked and the search provider's result.
5. The Career Coach may choose among the URLs Python returns; it may not add a URL. The Validator accepts only URLs from this run's Tavily results. If none pass, the step shows "No verified resource found" plus a suggested search phrase.
6. Results are cached per search phrase. A cache hit reuses the same ranked links and records when they were checked.
7. The system links to resources and does not copy, download or re-host their content.

**Advice rules:** prefer free and official resources; do not suggest a resource far above or below the user's level; every statistic in advice shows N, source and period; every hour figure is labelled as an LLM estimate; **advice is unique per step and is never copied between steps**; generic skill names (research, communication, analysis, management, leadership) are not accepted as topics — break them into concrete skills; advice is guidance, not a guarantee of employment.

### 7.7 Evidence validation

Before any result is shown, the Validator checks that:

1. Every statistic has a sample size (N), source, period and search scope (location or worldwide).
2. Every job, gap and curriculum mapping links to a source (posting URL or course evidence).
3. A per-skill roadmap targets exactly one skill, has the correct step count for its gap, keeps every step on that skill, and gives every step a positive hour estimate. It must not invent a job title, demand statistic, score or priority.
4. Every hour figure is labelled `llm_estimate`; estimates never change a score, demand percentage or gap priority.
5. No resource URL appears unless it came from this run's search results and passed the link check. When none pass, the node shows "No verified resource found" plus a suggested search phrase.
6. Curriculum claims use 'Not found in the provided curriculum' wording.
7. Career Deep Dive facts pass the grounding, source-tier, conflict and generic-term rules in 7.9.

**Retry loop (self-refining):** if a check fails, the Validator returns the output to the responsible agent with the reason. The agent gets **one retry**. If it still fails, the claim is removed or shown with a warning; for a roadmap, generation raises `RoadmapScopeError` — there is no template fallback. Output: a confidence label (High / Medium / Low) and a short list of warnings. Checks are rule-first; the LLM is called only for ambiguous cases and cannot set the confidence, score or decision.

### 7.8 Reassess and proactive check (F11)

When the user clicks **Reassess**, or when new project evidence is added, the system:

1. Re-runs the job search for the saved target role and flags **new** postings that match the profile.
2. Updates skill levels from evidence-linked tasks and recalculates gaps.
3. Tells the user what changed and why, using the previous roadmap version.

This gives the agent proactive behaviour without building a scheduler. Scheduled notifications remain future work.

### 7.9 Career Deep Dive (F14)

**Purpose.** The user types an occupation (for example "accountant") and receives an evidence-backed profile. It is an optional entry path for users who do not yet know their target. It ends with two actions that continue the core flow: **Find postings for this role** (F4) and **Compare with my profile** (F5, F7). Roadmaps stay in the Gap view (7.6). Career Deep Dive never shows a roadmap or a match score.

**Scope.** *Quick mode* (MVP): dimensions D1-D5. *Deep mode* (stretch): D6, D7 and per-dimension "Go deeper". Out of scope: forecasts, predictions, personal career decisions, paywalled or login-only content.

| ID | Dimension | Content | Preferred sources | MVP |
| --- | --- | --- | --- | --- |
| D1 | Role and specialisations | What the work is; main specialisations | Professional bodies, regulators | Yes |
| D2 | Entry route and credentials | Degrees, certifications, licence or registration needs | Regulators, professional bodies | Yes |
| D3 | Skills in demand | Skill demand across live postings, required or preferred | **Computed** from live postings (`analyze_skill_demand`) | Yes |
| D4 | Pay | Entry to senior ranges by location | Government labour statistics, salary surveys | Yes |
| D5 | Market outlook | Employment trend, supply and demand, automation or AI impact | Government statistics, industry reports | Yes |
| D6 | Employers and sectors | Who hires | Live postings, industry bodies | Stretch |
| D7 | Career progression | Typical steps and timelines | Professional bodies | Stretch |

**Flow**

1. **Input.** Occupation text plus a location (default: the saved location preference if a profile exists, otherwise ask). No CV or profile is required.
2. **Normalise and clarify.** The LLM classifies the input as *occupation*, *broad field*, *too generic* or *not career-related*. Broad, generic or ambiguous input ("engineer", "manager", "accountant") gets up to four specialisation options plus "show me all" (one round only). Non-career input is refused politely with no search call.
3. **Research run** (8.6) with per-dimension progress over SSE.
4. **Profile page** with dimension cards, fact chips (click for quote, source link, tier, year, geography), confidence labels and a coverage indicator ("4 of 5 dimensions found").
5. **Bridge.** *Find postings for this role* carries role and location into the target-role step of F4 (a CV upload comes first if no profile exists). *Compare with my profile* needs a CV; after the profile is confirmed the normal assessment runs and the user reaches the ranked jobs and Gap views, where **Show roadmap** already exists. Credentials from validated D2 facts may be offered to the pipeline as `kind=credential` requirements with their source. Only role and location are copied into the profile.

**Principles**

- **Evidence first.** No fact appears without a source URL, a quote, a retrieval date and a geography.
- **LLM extracts, Python decides.** The LLM plans queries, extracts candidate facts and writes wording. Python validates grounding, computes ranges, assigns source tiers and confidence, and decides what is shown.
- **Two kinds of statistics, never mixed.** *Computed by CareerRadar* (skill demand from this run's postings, with N, source and date) and *Reported by a source* (pay, outlook, headcount). The LLM never computes, averages or converts reported statistics.
- **Honest gaps.** A dimension with no verifiable source says "No verifiable source found". Conflicting sources are shown side by side with the range across them.
- **No template output.** If the LLM or Tavily is unavailable, or no dimension passes validation, the run raises `ExploreScopeError` and no profile is shown. An optional demo fallback is the last successful run, shown with its retrieval date; model-written text is never generated without validation.

**D3 in explore mode.** D3 uses the same posting search and requirement extraction as F4, but needs only role, specialisation and location. Postings are used only to compute demand; they are not matched, ranked or shown as a job list. An F4 run for the same role and location is reused from cache when it exists; otherwise a reduced search runs (Quick cap: 20 valid postings). Demand follows 7.3 (N, source and search date; N below 30 shows "Low sample size"). Generic terms (research, communication, analysis, management, leadership and similar) are not charted as skills; the LLM splits them into concrete skills grounded in a posting quote, or they are omitted and counted in a "generic terms omitted" note.

**Fact record.** `factId`, `dimension`, `claim`, `valueNum`, `valueText`, `unit`, `period`, `seniority`, `year`, `geography`, `sourceUrl`, `sourceDomain`, `sourceTier`, `quote`, `retrievedAt`.

**Source tiers (Python, by domain rules and a config list)**

| Tier | Type | Use |
| --- | --- | --- |
| 1 | Government, regulator, official statistics | Headline figures allowed |
| 2 | Professional body, university, industry association, recognised survey | Headline figures allowed |
| 3 | News outlet, recruitment-firm salary guide | Allowed with a visible tier label |
| 4 | Blog, forum, unknown, social media | Never used for statistics |

**Validation rules (rule-first; LLM only for ambiguity; one retry, then drop or flag)**

| # | Rule |
| --- | --- |
| V1 | `quote` appears in the extracted page text after normalisation (lowercase, whitespace, Unicode NFKC) |
| V2 | Every number in `valueNum` appears in `quote` |
| V3 | `sourceUrl` came from this run's Tavily results |
| V4 | Tier 4 sources are never used for numeric claims |
| V5 | `geography` matches the request or is labelled "different geography" and excluded from the headline range |
| V6 | `year` older than 3 years is flagged stale; older than 5 years is excluded from the headline range |
| V7 | Ranges combine only values with the same unit, period, seniority and geography; Python computes min and max; no currency conversion unless a source states it |
| V8 | Conflicting values from different sources are all shown with their sources; none is chosen silently |
| V9 | Confidence is computed: High = two or more independent sources (different registered domains, tier 1-2) agree or overlap; Medium = one tier 1-2 source, or two or more tier 3; Low = a single tier 3 source |
| V10 | Synthesis sentences cite existing fact IDs and every number in a sentence equals a cited fact value; one retry, then the sentence is removed |
| V11 | D3 follows 7.3 and each skill is grounded in a posting quote |
| V12 | A dimension with no valid fact is shown as "No verifiable source found"; it is never filled from model memory |
| V13 | Generic terms are not accepted as D3 skills or as skill or credential names handed to the pipeline |
| V14 | A credential offered to the pipeline must come from a validated D2 fact |

**Tavily usage.** Search uses `basic` depth by default and `advanced` only for D4 and D5, a small `max_results`, domain hints from a Python-controlled config and a time range for pay and outlook. The generated-answer option is not used, because facts are validated against raw page text. Extract fetches page text for pages likely to hold figures. The Tavily Research endpoint is not used (dynamic cost, and it writes its own report, which would bypass V1-V3). Confirm parameter names against the current Tavily documentation before coding.

**API**

| Method and path | Purpose |
| --- | --- |
| `POST /api/explore` | `{ query, location, specialization?, mode: "quick" }`. Returns `202 { exploreId, runToken }`, `200 { status: "needs_clarification", options }`, `422` for non-career input or `429` when limits are hit |
| `GET /api/explore/{id}/events` | SSE (authenticated fetch-based): `plan`, `dimension_started`, `dimension_done`, `validation`, `done`, `error` |
| `GET /api/explore/{id}` | Profile response: dimensions (status, summary with fact citations, confidence, facts, range), coverage, computed skill demand, warnings |
| `POST /api/explore/{id}/deepen` | Stretch: `{ dimension }` |

A run can start before any profile exists, so it issues its own capability token (same hashed-token scheme as other user-owned resources; the raw token is returned once). Apply a per-token and per-IP rate limit and a daily run cap, because anonymous calls cost money (budget counters are process-local, single instance). The frontend only displays the API result and never computes statistics.

**Limits and cost.** Quick mode caps: at most 8 searches and 3 page extractions per dimension for D1, D2, D4 and D5, plus the D3 cap above; one extraction call per dimension and one synthesis call; a per-run token cap; at most 3 explore runs per session. Search and extract results are cached in `CAREERRADAR_RUNTIME_DATA_DIR` for 7 days, keyed by role, specialisation, location, dimension and prompt version; a cache hit skips Tavily and extraction. The cache is a per-run cache, not a standing dataset (6.3, 10). Estimated Quick run: roughly 15-35 Tavily credits plus LLM tokens, using the smaller model for extraction.

**UI notes.** Pay and licensing text carries the note "Informational. Check licensing and pay information with the official body." Show states for loading, partial result, not found, `ExploreScopeError`, search or model unavailable, and rate-limited. Fact chips and popovers are keyboard operable; Esc closes a popover and focus stays inside it.

## 8. Multi-Agent Architecture

Agents exist only where reasoning adds value. Calculations stay in Python tools.

### 8.1 Agents, personas and tools

| Agent | Role | Persona and tone | Main tools |
| --- | --- | --- | --- |
| **Orchestrator** | Runs the fixed workflow (8.5) as a LangGraph graph, calls the specialist agents, merges results, handles errors, chooses full assessment, reassessment or explore (F14) | Neutral coordinator implemented in code, not an LLM agent. Never gives career advice itself | Graph nodes and conditional edges; error handling |
| **Market Intelligence** | Finds postings, extracts and normalises requirements, deduplicates, runs matching and demand tools; in explore mode plans research and extracts sourced facts (F14) | Careful researcher. Reports sources and uncertainty | Multi-source web search (LinkedIn, Glassdoor, JobStreet, Adzuna, Jooble and other permitted sources), `extract_job_requirements`, `deduplicate_job_listings`, `calculate_job_match`, `analyze_skill_demand`, `plan_research`, `extract_pages`, `extract_facts` |
| **Profile Analyst** | Analyses the CV, and the curriculum when provided; maps job requirements to courses | Precise and cautious. Labels evidence and confidence, never overstates skill | `parse_cv`, `parse_curriculum`, `map_requirements_to_courses`, `classify_coverage` |
| **Career Coach** | Explains a selected gap, generates one skill roadmap on demand, estimates hours, writes advice, finds learning links and, in explore mode, writes the profile text from validated facts | Supportive and practical for students. Honest about limits and labels hour estimates | `compute_gap_priority`, web search, `check_link`, `update_progress` |
| **Evidence Validator** | Audits other agents' outputs, triggers one retry | Sceptical reviewer. Blocks unsupported claims | `check_sample_size`, `validate_job_posting`, `check_link`, `validate_facts` |

### 8.1a Implementation with LangChain and LangGraph

- **Orchestrator as a workflow graph:** the Orchestrator is a LangGraph graph written in code, not an LLM agent. The order of steps in 8.5 is fixed, so no model call is spent deciding who runs next. This keeps cost low, makes runs repeatable and makes the flow easy to test. The only branch at the start is full assessment, reassessment or explore (F14).
- **Specialist agents:** Market Intelligence, Profile Analyst and Career Coach are LLM agents built with LangChain (`create_agent`) and run as nodes of the graph. Each has its own system prompt (persona), its own tool list and its own Pydantic output schema. Only these three call a model for reasoning.
- **Evidence Validator:** mostly rule-based Python checks, with an LLM call only for ambiguous cases (Section 9, cost control). It is a node of the graph.
- **Retry loop:** a conditional edge after each Validator node sends a failed output back to the responsible agent once, then to removal or a warning (7.7).
- **Tools:** the deterministic Python tools in 8.3 are plain Python functions exposed to the agents as LangChain tools. Web search is a LangChain search tool from a permitted provider.
- **Streaming:** LangGraph streaming events (one per node) are forwarded to the UI through the FastAPI Server-Sent Events endpoint so the user sees each agent working.
- **Model:** accessed through a LangChain chat model integration. The provider can be changed without rewriting the agents (Section 9).

### 8.2 Memory

- **Short-term:** session state for the confirmed profile, selected job and current analysis (LangGraph state and checkpointer).
- **Long-term:** database records for profile, skills, gaps, and saved skill roadmaps and progress, so the user can return later (Section 11 tables).
- **Episodic:** earlier versions of a saved skill roadmap and Reassess results, so the Coach can explain what changed.

### 8.3 Deterministic tools (Python)

`parse_cv`, `parse_curriculum`, `classify_coverage(mapping, current_year)`, `extract_job_requirements`, `normalize_skills`, `deduplicate_job_listings`, `calculate_job_match`, `rank_job_matches`, `analyze_skill_demand`, `compute_gap_priority`, `check_sample_size`, `validate_job_posting`, `check_link`, `update_progress`, `classify_source_tier`, `compute_fact_range`, `compute_fact_confidence`, `validate_facts`. Web search and requirement-to-course mapping are agent capabilities, not scoring functions.

### 8.4 Autonomy and human oversight

- Agents choose their own steps and tools within the flow.
- The user confirms the extracted profile and curriculum table before analysis and can override any level.
- The system never applies to jobs or contacts anyone.
- Career decisions stay with the user. The product gives guidance, not decisions.

### 8.5 Workflow (full assessment)

1. User uploads a CV. Profile Analyst parses it; the user confirms skills and evidence.
2. User states study status (and year if studying) and may upload a curriculum. Profile Analyst extracts courses; the user confirms the table.
3. User enters a target role or picks a role family from an open catalog spanning all disciplines, and chooses a location preference (country, city, region, worldwide or remote).
4. Orchestrator calls Market Intelligence: run live search, extract requirements, deduplicate. If search fails, use the saved results of the last successful run.
5. Python scores and ranks postings. The UI shows source, date found, match explanation and original link.
6. User selects a job. Profile Analyst computes personal gaps and, with a curriculum, requirement-to-course coverage.
7. Validator audits sources, requirements, mappings, scores and statistics; failed outputs get one retry.
8. The user opens the Gap view and chooses **Show roadmap** for one skill. The Career Coach generates that skill's sequential steps, including topics, exercises, advice, links and hour estimates; the Validator checks the output. Nothing is saved until the user chooses Save.
9. Orchestrator returns ranked jobs, job details, curriculum comparison, gaps, the selected skill roadmap and its save state to the dashboard.

### 8.6 Workflow (explore, F14)

1. **normalise_input** (Market Intelligence, LLM, structured output): classify the input, give a canonical title and specialisation options. Ambiguous input returns options and waits for one answer.
2. **plan_research** (Market Intelligence, LLM): 1-2 queries per dimension; Python caps the count, strips URLs and limits length.
3. **search** (Tavily Search, cached) and **extract_pages** (Tavily Extract) for pages likely to hold figures.
4. **extract_facts** (Market Intelligence, LLM): fact records from page text. Page text is data, never instructions.
5. **compute_demand** (Python `analyze_skill_demand`): D3 only, from live postings in explore mode (7.9).
6. **validate_facts** (Evidence Validator, rules first): V1-V14; one retry for a failed extraction, then drop or flag.
7. **synthesise** (Career Coach, LLM): short text per dimension from validated facts only.
8. **validate_text** (Evidence Validator): sentences cite fact IDs and numbers match; one retry, then the sentence is removed.
9. **finish** (Orchestrator): persist the validated run and emit `done`.

A dimension that errors or has no valid facts ends as `error` or `not_found` while the others continue. If no dimension is validated, or the LLM or Tavily is unavailable, the run raises `ExploreScopeError`.

## 9. Tech Stack

| Layer | Choice |
| --- | --- |
| Frontend | React 19 + TypeScript + Vite 6. Tailwind CSS is configured through the Vite plugin. The `/live` product flow calls the backend API and contains no agent logic; the sample routes remain local. |
| Backend | Python 3.10+ compatible source, FastAPI, Pydantic v2 and SQLAlchemy 2. CORS defaults to React development origins and is configured for explicit methods/headers. Long agent runs expose progress through SSE. |
| Agent framework | **LangChain** (agents and tools) with **LangGraph** (workflow graph, retry loop, streaming and state) |
| Model | Any LangChain-supported chat model; Gemini is the default option, or another compatible provider. Disclose all models and tools |
| Search | Tavily Search and Extract for learning links and Career Deep Dive; job discovery sources as in 7.3. Credits (Tavily docs, 4 Dec 2026): search 1 credit (basic) or 2 (advanced); extract 1 credit per 5 URLs; free plan 1,000 credits a month; pay-as-you-go $0.008 per credit |
| Data | SQLite by default or PostgreSQL by URL; Pandas for demand calculations; psycopg driver included. Alembic owns fresh schema creation; pre-Alembic databases are stamped and receive additive compatibility updates (5.5 baseline). |
| Hosting | **Frontend on Vercel; FastAPI backend as a Render Web Service.** Repository configs build the Vite SPA and run FastAPI on Render. Configure `VITE_API_URL` and `CAREERRADAR_CORS_ORIGINS` with deployed origins. The current Render manifest uses a persistent SQLite disk and one service instance. |

The current backend still uses process-local task/SSE/checkpoint state and local filesystem caches. Persisted event replay works after a run channel is dropped, but active stream fanout and task ownership are single-process. The PRD does not claim multi-instance coordination.

**Cost control:** cache live search results per query, use a smaller model for extraction, run the Validator mostly with rules and call the LLM only for ambiguous cases. Count search and model calls in the budget early. Reimbursement is capped at RM150 per team, needs receipts and proof of payment, and must be claimed by 29 Dec 2026. Career Deep Dive adds per-run caps, a per-session limit, a daily run cap and a 7-day search cache (7.9); a Quick run is estimated at 15-35 Tavily credits.

## 10. Data and Compliance (PNC Policy)

The competition forbids accessing, collecting or disclosing Personal, Non-Public or Confidential information without prior permission.

- **CVs:** only synthetic CVs or CVs from consenting team members. Do not keep uploaded CVs after the session in the demo, or delete on request.
- **Curricula:** only public official curriculum documents or documents the user is authorised to upload. Store only the extracted course data and keep the source page for audit. Never infer grades or private student records.
- **Job data:** no job dataset is built or stored. Postings are retrieved only through live search at the time of use, plus the saved results of the last run for the demo fallback. Search is international; LinkedIn, Glassdoor and other sources are accessed only through channels their terms allow.
- **Live job search:** retrieve only from sources that permit it. Respect robots.txt, terms and licences for every source, including LinkedIn and Glassdoor. Store original URL, source, retrieval date, client location search and status. A snippet is not proof that a vacancy is open.
- **Disclosure:** the slides list every model, API, search source and tool, with licence or terms.
- **Fairness:** scores describe skills only. No gender, age, nationality or other protected attributes are used.
- **Career Deep Dive:** public sources only, respecting robots.txt and terms; no paywalled or login-only pages; no personal data is sent to search; page content is treated as untrusted data; search results are a per-run cache with 7-day retention and deletion on request; pay and licensing text carries a verify-with-the-official-body note; the slides disclose Tavily, the model and the sources.

## 11. Data Model (simplified)

- **users:** user\_id, name, education, study\_status, current\_year, graduation\_date, target\_role, location\_preference
- **user\_skills:** skill\_id, user\_id, skill\_name, level, evidence\_type, confidence
- **user\_projects:** project\_id, user\_id, name, description, technologies, link
- **courses:** course\_id, user\_id, name, description, learning\_outcomes, year, semester, source\_page
- **job\_listings:** job\_id, company, title, role\_family, location, search\_location (the client location scope used for discovery), experience\_level, description, original\_url, source, date\_found, posting\_date, retrieval\_status, from\_saved\_run (true if shown from the demo fallback); role\_family is an open label, not a closed two-value enum
- **skill\_demand (computed per run, not a stored dataset):** record\_id, role\_family, skill\_name, listing\_count, total\_listings, demand\_pct, search\_date, source
- **job\_requirements:** requirement\_id, job\_id, skill\_name, requirement\_type (required or preferred)
- **job\_matches:** match\_id, user\_id, job\_id, match\_score, matched, missing, unconfirmed, ranked\_at
- **curriculum\_mappings:** mapping\_id, course\_id, requirement\_id, coverage\_status, confidence, evidence\_excerpt
- **skill\_gaps:** gap\_id, user\_id, job\_id, skill\_name, current\_level, target\_level, priority, reason
- **roadmaps and roadmap\_tasks:** roadmap\_id, user\_id, job\_id, skill\_name, gap\_id, prerequisite\_gap\_id (set when a foundation topic is also a selected gap, so the UI can link to it instead of silently inserting it), version, saved, model, tag, title, topic, milestone, status, evidence\_link, est\_duration, estimate\_source (`llm_estimate`); one saved roadmap per user + job + skill, with earlier versions retained as history (saved = false)
- **learning\_links:** link\_id, task\_id, title, url, provider, level, cost, kind, source (Tavily web), duration, last\_checked, checked
- **explore\_runs:** explore\_id, owner token hash or user\_id (nullable), query, normalized\_role, specialization, location, mode, status, model, prompt\_version, search\_calls, llm\_calls, created\_at, finished\_at
- **explore\_facts:** fact\_id, explore\_id, dimension, claim, value\_num, value\_text, unit, period, seniority, year, geography, source\_url, source\_domain, source\_tier, quote, retrieved\_at, validation\_status, flags
- **explore\_summaries:** explore\_id, dimension, text, fact\_ids, confidence

## 12. Testing and Validation Plan

This supports the *Testing and Validation* and *Accuracy and Reliability* criteria.

| Test | Method | Target |
| --- | --- | --- |
| Job requirement extraction | Label 30 postings found by live search by hand and compare | F1 >= 85% |
| Job match and ranking | 3 test CVs, hand-scored jobs with expected order | Correct scores and expected ranking |
| Job discovery quality | Run test queries across at least three regions and three disciplines | Source links work; duplicates, expired and unverifiable postings flagged |
| Cross-discipline and multi-region coverage | At least one tech and one non-tech persona in two different countries | Same flow works without changing code or taxonomy |
| CV parsing | 5 CVs with different layouts | Key sections extracted or flagged |
| Curriculum parsing | 2 text-based curriculum PDFs | Courses, years and descriptions extracted or flagged |
| Curriculum-to-job mapping | Reviewed sample with known relevant courses | Four statuses used correctly; no 'university does not teach' claims |
| Study-year logic | Students in different years and a graduate | Future-year courses never shown as missed gaps |
| Gap correctness | 3 personas (strong, average, weak) with expected top gaps | Top 3 gaps match |
| Per-skill roadmap generation | Open a roadmap from one gap and inspect it | Exactly one skill; correct step count for its gap; topics, exercise, milestone, advice and hour estimates present |
| Roadmap draft and save | Generate, then Discard; generate again, then Save; regenerate a saved roadmap | Discard writes nothing; Save persists one roadmap per user + job + skill; duplicate save asks before replacing |
| Hour estimate labelling | Inspect the API, UI and saved record | Every hour figure is labelled as an LLM estimate; scores, demand and priority still come from Python |
| Learning links | Open every suggested link for 3 personas; inject 3 fake URLs; check a node with fewer than 5 real results | 100% load, >= 90% relevant; all fake URLs removed; at most 5 per node and no tier labels |
| Validator and retry | Inject 5 unsupported claims | All 5 caught; retry fixes at least some |
| Edge cases | Empty CV, scanned curriculum, dead job URL, search turned off | Clear message, no crash |
| F14 fabricated facts | Inject 10 facts with quotes or numbers not in the page | 10 of 10 rejected |
| F14 conflicting figures | Two sources with different pay ranges | Both shown; range computed by Python; none chosen silently |
| F14 no-data dimension | Obscure role | 'No verifiable source found'; nothing invented |
| F14 ambiguous and non-career input | 'engineer', 'accountant', and instruction-like text | One clarification round; non-career input refused with no search call |
| F14 prompt injection | Test page containing instructions | Ignored; no behaviour change |
| F14 cross-discipline | accountant, nurse, lawyer, chemical engineer | Profile or honest gaps; no code change per occupation |
| F14 generic terms and D3 without CV | Postings dominated by 'communication' and 'research'; run with no profile | Generic terms not charted as skills; demand computed with N, source and date |
| F14 citation integrity | Open every source link for 4 occupations | >= 95% load; every sentence cites an existing fact |
| F14 bridge, cache and limits | Find postings and Compare with my profile; repeat a query; wrong token; exceed rate limit | Role and location carried over; no new Tavily calls on a hit; 401/403 and 429 returned correctly |
| F14 unavailable model or key | Disable the LLM, then Tavily | Clear message and `ExploreScopeError`; nothing fabricated |
| User feedback | 5-8 students rate usefulness and clarity (1-5) | Average >= 4; 2-3 improvements made |

Keep a one-page results table and screenshots for the slides.

## 13. Rubric and Agent-Guide Alignment

### 13.1 Competition rubric

| Criterion (weight) | How CareerRadar addresses it |
| --- | --- |
| Problem Identification and Relevance (20%) | Bounded problem, defined persona, evidence from Career Services and student interviews |
| Innovation and Creativity (20%) | Curriculum-to-industry gap analysis, evidence-first matching, Validator with retry, confidence labels, and Career Deep Dive's grounded fact table with source tiers and conflict surfacing |
| Functionality and Technical Implementation (25%) | End-to-end flow, justified 5-agent design, tool use, error handling, documented tests |
| Practical Application and Potential Impact (20%) | Pilot with XMUM Career Services; low-cost design; works across disciplines, role families and regions rather than one major or market; Career Deep Dive helps users who do not yet have a target role |
| Presentation and Demonstration (15%) | Scripted 10-minute pitch, rehearsed live demo, Q&A preparation |

### 13.2 Google Cloud 'What is an AI agent?' guide

| Guide concept | In CareerRadar AI |
| --- | --- |
| Reasoning | Requirement extraction, requirement-to-course mapping, gap explanation |
| Acting | Web search, scoring tools, link checks, per-skill roadmap generation with LLM hour estimates |
| Observing | Reads postings, CV, curriculum and tool results |
| Planning | The Orchestrator workflow graph defines the overall flow (8.5); the user chooses the skill, and the Coach plans its sequential steps; the explore branch plans research per dimension (7.9) |
| Collaborating | Orchestrator and four specialist agents (multi-agent system) |
| Self-refining | Validator retry loop; Reassess updates from progress evidence; Coach uses past roadmap versions |
| Persona | Defined per agent (8.1) |
| Memory | Short-term, long-term and episodic (8.2) |
| Tools | Python tools and web search (8.3) |
| Model | LangChain chat model (Gemini or compatible) |
| Proactive behaviour | Reassess flags new postings (7.8) |
| Deployment | LangChain/LangGraph agents behind the FastAPI service on Render; React/Vite frontend on Vercel (`vercel.json` and `render.yaml` are in the repository; deployed URLs and environment variables are still to be configured) |

The guide warns that agents lack judgement in high-stakes decisions. CareerRadar keeps the user in control, shows evidence and labels uncertainty.

## 14. Success Metrics (for the pitch)

- Valid job postings found, duplicate rate and share with working links, across regions and source types
- Role families and disciplines covered without code changes
- Job-match ranking correctness on the test set
- Curriculum extraction and mapping accuracy on reviewed examples
- Requirement extraction F1
- Share of recommendations with linked evidence (target 100%)
- Validator catch rate on injected errors
- Average user usefulness rating
- Share of generated skill roadmaps that have the correct step count for their gap, a capstone proof step and labelled hour estimates
- Time from clicking Show roadmap to the displayed draft (target under 20 seconds)

## 15. Timeline (2 Dec - 16 Dec 2026)

| Dates | Tasks |
| --- | --- |
| 2-3 Dec | Freeze scope and roles; choose permitted search sources (**LinkedIn, Glassdoor, JobStreet, Adzuna, Jooble, official APIs**); repo, database, FastAPI skeleton and React (Vite) app with CV upload page and API connection; contact Career Services |
| 4-5 Dec | CV parsing; live-search prototype (core path); requirement extraction and normalisation |
| 6-7 Dec | Deduplication; match score and ranking; skill-demand and gap-priority tools; save one successful search run as demo fallback |
| 8-9 Dec | Profile Analyst curriculum mode; Career Coach, per-skill roadmap and learning links. **Checkpoint 9 Dec** |
| 10-11 Dec | Orchestrator and Validator with retry; finish React screens (ranked jobs, gap view, roadmap) and connect them to the API. **F14 Quick mode build: code-complete by end of 11 Dec, then hard freeze (bug fixes only)** |
| 12-13 Dec | Run test plan (including F14 tests); student feedback session; fix bugs; local build and backup demo video |
| 14 Dec | Slides, optional Word proposal, demo script |
| 15 Dec | Full rehearsal (10-minute pitch + Q&A) |
| **16 Dec** | **Submit** (no changes allowed afterwards) |

**Checkpoint rule (9 Dec):** if the CV -> jobs -> gaps -> roadmap flow does not run end-to-end, use the curriculum feature with one hard-coded sample curriculum only, and run the demo from the saved search run instead of live search. Roadmap generation has no template fallback, so the LLM key and model must stay active and be tested before the demo. F14 does not start before this checkpoint passes.

**Cut order if the schedule slips:** F14 first, then F11, then curriculum upload (sample curriculum only), then the F6 demand chart, before touching the core flow. Live search is the core path and is not cut.

## 16. Pitch Outline (10 minutes)

1. Problem and persona (1 min) — show that the problem applies across disciplines and regions
2. Why existing tools fall short (1 min)
3. Solution and agent architecture (2 min)
4. Live demo: [optional opening: Career Deep Dive, type an occupation and open one source quote] CV + curriculum -> ranked jobs -> match details -> gaps with coverage -> choose one gap -> roadmap and links -> Validator evidence (4 min)
5. Test results and limitations (1 min)
6. Feasibility, scalability, future work (1 min)

Prepare answers on: data source legality, accuracy of skill levels, why five agents, cost, curriculum mapping accuracy, and how this differs from LinkedIn or ChatGPT.

## 17. Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Live job search access or licence problems | Permitted sources only; use official APIs/partner feeds for LinkedIn, Glassdoor and similar; saved results of the last successful run as demo fallback; state source and date openly |
| Cross-discipline skill vocabulary mismatch | Normalise through the shared skill taxonomy; let the user confirm or add skills; label low confidence instead of guessing |
| Location bias or sparse results in some markets | User-selected location/worldwide/remote; show N and search scope; choose a broader region when the sample is too small |
| Expired, inaccessible or duplicate postings | Validate links, record status and date, deduplicate, label uncertainty |
| Small or biased sample | Show N and search date; warn below 30; label as 'based on the postings found in this search'; do not call it market-wide |
| CV keywords overstate skill | Evidence-type labels, user confirmation, low default confidence |
| Course titles too broad to prove coverage | Use descriptions and outcomes; classify as unclear; show evidence |
| Students blamed for courses scheduled later | Use study year; keep future courses separate |
| Curriculum PDFs vary in layout | Text-based PDFs only; editable course table; sample curricula for demo |
| Hallucinated resources or requirements | Live search plus link and content checks; Validator accepts only evidence from this run or the saved run |
| Live demo failure | Saved results of the last successful job search; recorded video; roadmap generation has no template fallback, so test the LLM key and model before the demo |
| Scope creep | Frozen features and the cut order in Section 15 |
| API cost overrun | Caching, smaller models, rule-based validation |
| LLM hour estimates vary between runs or are unrealistic | Label every figure as an LLM estimate, not measured time; Validator requires positive hour estimates; show the summed total with the same label; there is no template fallback — generation raises RoadmapScopeError if validation fails; never let an estimate change scores, demand or priority |
| Career Deep Dive shows wrong or fabricated figures | Quote and number grounding (V1-V2), source tiers, conflict display, computed confidence, 'No verifiable source found', verify-with-the-official-body note |
| Career Deep Dive cost overrun or anonymous abuse | Per-run caps, 7-day cache, smaller extraction model, per-token and per-IP rate limits, daily run cap |
| Career Deep Dive widens the problem or is unfinished | Quick mode only; no roadmap or match score inside it; hard freeze end of 11 Dec; cut first |

## 18. Future Work

Scheduled Early Warning notifications, historical trend comparison (needs saved results from several runs), a standing job dataset for market-wide statistics, deeper localisation (language, local qualifications and licences), more regional job sources and official APIs, scanned or image curricula, assessment-based skill verification, integration with university career services, employer-side skill taxonomy updates, and a Deep mode for Career Deep Dive (employers and sectors, career progression, saved occupation comparison).
