# CareerRadar AI - Product Requirements Document

**Version:** 5.3 (universal scope: all academic majors, international job discovery, LinkedIn/Glassdoor sources; agent framework: LangChain + LangGraph instead of Google ADK; no stored dataset; statistics computed from postings fetched per run) | **Competition:** XMUM AI Agent Innovation Competition 2026 | **Submission deadline:** 16 Dec 2026 | **Final:** 20 Dec 2026

## 1. What Changed in v5.0

v5.0 keeps the v4.0 vision (live job matching plus CV and curriculum analysis) but makes it buildable in the 14 days left. It also closes four gaps found when comparing v4.0 with Google Cloud's 'What is an AI agent?' guide.

| Area | v4.0 | v5.0 |
| --- | --- | --- |
| Curriculum agent | Separate Curriculum Analysis Agent | Merged into one **Profile Analyst Agent** with two modes: CV only, or CV + curriculum |
| Agent definition | Roles only | Persona, tools and memory defined per agent (Section 8) |
| Proactive behaviour | None (Early Warning was Future Work) | Reassess re-searches jobs and flags new matching postings (F11) |
| Self-correction | Validator removes or flags failures | Validator sends a failed output back for one retry before removing it |
| Data paths | Live search and dataset treated equally | **v5.1: postings come only from live fetch (APIs and permitted web search).** No dataset is collected or accessed. Statistics are computed in Python from the postings fetched in each run. Saved results of the last successful run are the demo fallback |
| Role families | 3 | Open and user-defined; the demo seeds AI/ML Engineer, Data Analyst and at least one non-tech family |
| Market scope | Malaysia-only | International; the user chooses a country, city, region or worldwide/remote |
| Source policy | JobStreet and a small allowlist | LinkedIn and Glassdoor are first-class sources alongside JobStreet, Adzuna, Jooble and other permitted sources |
| Career path view | Supporting view | Removed (job ranking already covers it) |
| Learning links | 7-step process with cache and ratings | Search, link check, Validator only |
| Frontend | Next.js | **React (JavaScript) from the start**, calling the FastAPI backend. No Streamlit prototype stage |
| Errors fixed | 'Four problems' listed five; '4-agent' vs 5 agents; broken section reference | Corrected |

**v5.2 change:** the agent framework is **LangChain with LangGraph** instead of Google ADK. The five roles, tools, memory, validation and workflow are unchanged. The Orchestrator is a LangGraph workflow graph rather than an LLM agent, which lowers cost and makes runs repeatable. Only the implementation layer (Sections 8.1, 8.2, 9 and 13.2) is updated.

**v5.3 change:** scope is universal by default. CareerRadar AI is **not tied to Malaysia, not tied to one discipline, and not tied to a fixed pair of role families**. Job discovery is international with a user-selectable location or worldwide/remote preference, and **LinkedIn and Glassdoor are included** as discovery sources alongside JobStreet, Adzuna, Jooble and other sources that permit access under their terms.

## 2. Product Summary

CareerRadar AI is a universal multi-agent career intelligence assistant designed for university students and fresh graduates across **all academic majors and all geographies**. The system is role-agnostic: the user may target an internship or entry-level role in any discipline, in any country or worldwide/remote. It finds relevant live postings, ranks them by profile-to-requirement match, shows which skills the user has, lacks or cannot yet prove, and, when a curriculum is given, shows which job skills appear in completed, current or future courses. It then builds an evidence-backed learning roadmap with advice and learning links.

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
4. **Deterministic numbers and validation:** scores and percentages are computed in Python, and a Validator agent checks claims before display.

## 6. MVP Scope

### 6.1 Core flow (must work end-to-end)

Upload CV -> choose study status (and optional curriculum) -> confirm extracted profile -> get ranked job postings -> select a job -> see skill gaps (with curriculum coverage if provided) -> get a roadmap with advice and learning links -> mark progress.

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
| F8 | Roadmap with advice and learning links | Must | 3-4 phases, milestone and portfolio project per phase, 1-3 checked links per task |
| F9 | Progress tracking | Must (basic) | Mark done, add project link; self-reported vs evidence-linked |
| F10 | Evidence Validator | Must | Evidence panel, confidence label, one retry, flags for weak or stale evidence |
| F11 | Reassess with new-posting check | Should | Re-runs the job search, flags new matching postings and updates the roadmap from completed evidence |
| F12 | Historical trend comparison | Future | Needs saved results from several runs over time |
| F13 | Scheduled Early Warning notifications | Future | Needs continuous collection |

### 6.3 Out of scope

Automatic job applications, recruiter communication, interview simulation, monitoring every job platform (we use search APIs and permitted sources, not exhaustive crawling), building or storing a standing job dataset, automated skill verification, scanned or handwritten curricula, and any claim that a skill is definitely not taught based only on a course title.

## 7. Functional Requirements

### 7.1 Profile, CV and academic context

- CV upload is **required** (PDF, max 5 MB). Extract skills, education, projects, experience and target roles.
- Each skill has an **evidence type**: *CV mention*, *project evidence*, *self-assessed* or *assessment-verified* (future). A CV-only skill defaults to low confidence until the user confirms it or links a project.
- The user can edit, add or delete any extracted item before analysis.
- Ask whether the user is **currently studying** or **graduated**. Ask for the current year (Year 1-4) only for current students.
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

- **Single path:** no job dataset or snapshot is collected. After the profile is confirmed, the Market Intelligence Agent runs live web search for entry-level and internship postings **worldwide or in the user's chosen location** from sources that allow access under their terms. Sources include **LinkedIn, Glassdoor, JobStreet, Adzuna, Jooble and other permitted job boards/company career pages**. Where a source restricts automated access, the system uses its official API, partner feed or search-engine result and opens only pages permitted by its terms and robots.txt. It opens the original posting where accessible and extracts the requirements. A search snippet alone is not a job description.
- The user can choose a country, city, region, **worldwide**, or **remote** preference. No country is the default market.
- Store title, company, location, experience level, description or excerpt, original URL, source, date found, posting date if known, and validation status.
- Deduplicate by canonical URL, or by company + title + location. Flag inaccessible, expired or unverifiable postings. Do not present them as confirmed vacancies.
- Postings fetched in a run are a sample of the market, not the whole market. Show when the search was run.
- **Demo fallback:** if live search fails, show the saved results of the last successful run, labelled with the date they were retrieved. This is a cache of one run, not a collected dataset.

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

### 7.6 Roadmap, advice and learning links

The roadmap is a user-controlled, evidence-linked plan for the selected job. It is shown in two views of the same data: a **roadmap list** (phases and tasks) and a **learning map** (clickable nodes). Clicking any task or node opens one modal with the advice, the marking control and checked learning links.

- **Inputs:** the selected job, the confirmed gaps from 7.5 and, optionally, the hours the user can study per week and a target date. If these are left blank, the roadmap shows estimated durations only and makes no time-fit claim.

#### Roadmap structure

- 3-4 phases starting with High-priority gaps. Each phase has objectives, a portfolio project, a milestone and an estimated duration.
- **Prerequisites inserted in dependency order.** If a gap skill depends on another skill the user has not confirmed (for example Docker before model deployment), the Career Coach inserts that prerequisite before the skill that needs it, even when its own priority is lower. A prerequisite already covered by the confirmed profile is not inserted. Depth is limited to two levels; deeper chains are mentioned as 'further background'.
- Each task shows: title, type (*prerequisite* or *target skill*), phase, current level -> target level, priority, curriculum status when available, objective, estimated time, milestone and status. A task milestone is a small deliverable or self-check the user does, not a graded test.
- Skills listed in 7.5 as 'coming in your curriculum' are not placed in the phases. They appear on the learning map as muted nodes.
- Task status: *not started*, *in progress*, *completed (self-reported)*, *completed (evidence linked)*.
- Every task ends with a **2-3 sentence advice note** (why this matters now, with real numbers) and **1-3 learning links** (title, provider, level, free or paid, date checked).

#### Mark what you already know

After the roadmap is generated, the user goes through it and marks tasks one by one. No quiz or test is used.

- Every task has a control: **I already know this**, **Not sure**, or **I need to study this** (the default). The same control appears in the node modal.
- Tasks marked 'already known' are collapsed and skipped. Python recalculates the estimated durations and the total roadmap length immediately.
- An 'already known' marking is labelled **self-reported** (evidence type *self-assessed*). The system does not verify it and does not claim the user has mastered the skill. The user can add a project link to turn it into evidence-linked progress (F9).
- A self-reported marking changes the roadmap only. It does not change the match score or the job ranking. Only evidence-linked progress feeds Reassess (7.8).
- If the user marks a dependent skill 'I need to study this' while its prerequisite is marked 'already known', the Career Coach suggests re-checking that prerequisite.
- The user can undo any marking and add a one-line note to a task.

#### Time fit and re-plan

- If hours per week or a target date were given and the roadmap is too long, the Career Coach says so and proposes which tasks to prioritise and which to postpone. It never pretends everything fits. Totals are computed in Python.
- When markings change or a task is marked done, Python recalculates the roadmap and the Coach shows a short note on what changed compared with the previous roadmap version (episodic memory, 8.2). Re-running the job search is not part of this; that is Reassess (7.8).

#### Learning map and node modal

- **Learning map:** nodes are grouped by phase. Prerequisite nodes connect to the skill nodes that depend on them. Node colour shows the marking: needs study, not sure or already known (self-reported); evidence-linked completion has its own marker. The same items also appear in the roadmap list.
- **Opening the modal:** click a node or a roadmap item. The modal contains:
  1. the node name, its type (prerequisite or target skill) and its phase;
  2. why it matters: current -> target level, priority, the demand evidence with N, source and search date, and the curriculum status when available;
  3. the advice note (2-3 sentences) written by the Career Coach for that task;
  4. the marking control and an 'add project link' action, so the user can update the plan without leaving the modal;
  5. the learning links.
- **Where the text comes from:** no extra model call is needed. The advice note is the one the Coach already wrote for the task, and the Validator checks that every statistic in it shows N, source and period.
- **Links in the modal:** grouped as 'Start here', 'Go deeper' and 'Practice', at most 3 per node. Each card shows title, provider, source-tier badge, type icon (video, article, documentation, practice), level, free or paid, duration (for videos) when available, date checked and an 'Open' button that opens in a new tab.
- A 'Find more' button asks the Coach for other options. It is limited to one refresh per node to control cost, and the new links go through the same checks.
- **Modal states:** loading, results, 'No verified resource found' with a suggested search phrase, and error. The advice note and the marking control stay visible even when no link is found. The modal never shows an unchecked link.
- Links for the first nodes are prepared in the background after the roadmap is built. Other nodes are fetched when first opened and then cached.
- **Keyboard support:** Esc closes the modal, and focus stays inside it while it is open.

**Example (Junior AI Engineer, Phase 3: Model deployment)**

> Advice: Deployment appears in many ML listings and you have no deployment project yet. Wrap your image classifier in a small API so employers can see it running.
>
> Learn: [FastAPI Tutorial - User Guide](https://fastapi.tiangolo.com/tutorial/) and [Get started with Docker](https://docs.docker.com/get-started/) (both beginner, free).
>
> Milestone: a working inference API in a Docker container, with a README on GitHub.

**How links are found**

1. The Career Coach agent searches the web for each node, using the skill and the user's level.
2. It prefers, in this order: Tier 1, official documentation and university open courseware; Tier 2, reputable platforms and educator channels; Tier 3, other web pages, used only if they pass the checks and labelled 'lower trust'. Free sources are preferred, and a paywalled resource is never the only option.
3. It keeps at most 3 links per node, ideally one video, one reading or documentation page and one practice item when available.
4. The Python tool `check_link(url)` opens each link and checks that it loads and the page title matches the skill. Failed links are dropped.
5. The Validator accepts only URLs that appeared in this run's search results and passed the check. If none pass, the app says 'No verified resource found'.
6. The system links to resources and does not copy, download or re-host their content.
7. A short backup list of official links for the demo role is kept in case search fails. It is a fallback, not the main method.

**Advice rules:** prefer free and official resources; do not suggest a resource far above or below the user's level; every statistic in advice shows N, source and period; advice is guidance, not a guarantee of employment.

### 7.7 Evidence validation

Before any result is shown, the Validator checks that:

1. Every statistic has a sample size, source and period.
2. Every job, gap and curriculum mapping links to a source (posting URL or course evidence).
3. No resource URL appears unless it came from this run's search results and passed the link check.
4. Curriculum claims use 'not found in the provided curriculum' wording.

**Retry loop (self-refining):** if a check fails, the Validator returns the output to the responsible agent with the reason. The agent gets **one retry**. If it still fails, the claim is removed or shown with a warning. Output: a confidence label (High / Medium / Low) and a short list of warnings.

### 7.8 Reassess and proactive check (F11)

When the user clicks **Reassess**, or when new project evidence is added, the system:

1. Re-runs the job search for the saved target role and flags **new** postings that match the profile.
2. Updates skill levels from evidence-linked tasks and recalculates gaps.
3. Tells the user what changed and why, using the previous roadmap version.

This gives the agent proactive behaviour without building a scheduler. Scheduled notifications remain future work.

## 8. Multi-Agent Architecture

Agents exist only where reasoning adds value. Calculations stay in Python tools.

### 8.1 Agents, personas and tools

| Agent | Role | Persona and tone | Main tools |
| --- | --- | --- | --- |
| **Orchestrator** | Runs the fixed workflow (8.5) as a LangGraph graph, calls the specialist agents, merges results, handles errors, chooses full assessment or reassessment | Neutral coordinator implemented in code, not an LLM agent. Never gives career advice itself | Graph nodes and conditional edges; error handling |
| **Market Intelligence** | Finds postings, extracts and normalises requirements, deduplicates, runs matching and demand tools | Careful researcher. Reports sources and uncertainty | Multi-source web search (LinkedIn, Glassdoor, JobStreet, Adzuna, Jooble and other permitted sources), `extract_job_requirements`, `deduplicate_job_listings`, `calculate_job_match`, `analyze_skill_demand` |
| **Profile Analyst** | Analyses the CV, and the curriculum when provided; maps job requirements to courses | Precise and cautious. Labels evidence and confidence, never overstates skill | `parse_cv`, `parse_curriculum`, `map_requirements_to_courses`, `classify_coverage` |
| **Career Coach** | Explains gaps, builds and adapts the roadmap, writes advice, finds learning links | Supportive and practical for students. Honest about limits | `compute_gap_priority`, web search, `check_link`, `update_progress` |
| **Evidence Validator** | Audits other agents' outputs, triggers one retry | Sceptical reviewer. Blocks unsupported claims | `check_sample_size`, `validate_job_posting`, `check_link` |

### 8.1a Implementation with LangChain and LangGraph

- **Orchestrator as a workflow graph:** the Orchestrator is a LangGraph graph written in code, not an LLM agent. The order of steps in 8.5 is fixed, so no model call is spent deciding who runs next. This keeps cost low, makes runs repeatable and makes the flow easy to test. The only branch at the start is full assessment or reassessment.
- **Specialist agents:** Market Intelligence, Profile Analyst and Career Coach are LLM agents built with LangChain (`create_agent`) and run as nodes of the graph. Each has its own system prompt (persona), its own tool list and its own Pydantic output schema. Only these three call a model for reasoning.
- **Evidence Validator:** mostly rule-based Python checks, with an LLM call only for ambiguous cases (Section 9, cost control). It is a node of the graph.
- **Retry loop:** a conditional edge after each Validator node sends a failed output back to the responsible agent once, then to removal or a warning (7.7).
- **Tools:** the deterministic Python tools in 8.3 are plain Python functions exposed to the agents as LangChain tools. Web search is a LangChain search tool from a permitted provider.
- **Streaming:** LangGraph streaming events (one per node) are forwarded to the UI through the FastAPI Server-Sent Events endpoint so the user sees each agent working.
- **Model:** accessed through a LangChain chat model integration. The provider can be changed without rewriting the agents (Section 9).

### 8.2 Memory

- **Short-term:** session state for the confirmed profile, selected job and current analysis (LangGraph state and checkpointer).
- **Long-term:** database records for profile, skills, gaps, roadmap and progress, so the user can return later (Section 11 tables).
- **Episodic:** earlier roadmap versions and Reassess results, so the Coach can explain what changed.

### 8.3 Deterministic tools (Python)

`parse_cv`, `parse_curriculum`, `classify_coverage(mapping, current_year)`, `extract_job_requirements`, `normalize_skills`, `deduplicate_job_listings`, `calculate_job_match`, `rank_job_matches`, `analyze_skill_demand`, `compute_gap_priority`, `check_sample_size`, `validate_job_posting`, `check_link`, `update_progress`. Web search and requirement-to-course mapping are agent capabilities, not scoring functions.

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
8. Career Coach builds the roadmap, advice and learning links; Validator checks the links.
9. Orchestrator returns ranked jobs, job details, curriculum comparison, gaps and roadmap to the dashboard.

## 9. Tech Stack

| Layer | Choice |
| --- | --- |
| Frontend | React (JavaScript) with Vite, from the start. A component library such as Material UI or Tailwind for speed, and a chart library (Recharts or Chart.js) for the demand chart. The frontend only calls the backend API and holds no agent logic |
| Backend | Python, FastAPI, Pydantic. CORS enabled for the React dev server. Long agent runs stream progress to the UI (Server-Sent Events) so the user sees each agent working |
| Agent framework | **LangChain** (agents and tools) with **LangGraph** (workflow graph, retry loop, streaming and state) |
| Model | Any LangChain-supported chat model; Gemini is the default option, or another compatible provider. Disclose all models and tools |
| Data | SQLite or PostgreSQL, Pandas |
| Deployment | Docker (backend, and the built React app served as static files); Cloud Run or a local build with a recorded backup |

**Cost control:** cache live search results per query, use a smaller model for extraction, run the Validator mostly with rules and call the LLM only for ambiguous cases. Count search and model calls in the budget early. Reimbursement is capped at RM150 per team, needs receipts and proof of payment, and must be claimed by 29 Dec 2026.

## 10. Data and Compliance (PNC Policy)

The competition forbids accessing, collecting or disclosing Personal, Non-Public or Confidential information without prior permission.

- **CVs:** only synthetic CVs or CVs from consenting team members. Do not keep uploaded CVs after the session in the demo, or delete on request.
- **Curricula:** only public official curriculum documents or documents the user is authorised to upload. Store only the extracted course data and keep the source page for audit. Never infer grades or private student records.
- **Job data:** no job dataset is built or stored. Postings are retrieved only through live search at the time of use, plus the saved results of the last run for the demo fallback. Search is international; LinkedIn, Glassdoor and other sources are accessed only through channels their terms allow.
- **Live job search:** retrieve only from sources that permit it. Respect robots.txt, terms and licences for every source, including LinkedIn and Glassdoor. Store original URL, source, retrieval date, client location search and status. A snippet is not proof that a vacancy is open.
- **Disclosure:** the slides list every model, API, search source and tool, with licence or terms.
- **Fairness:** scores describe skills only. No gender, age, nationality or other protected attributes are used.

## 11. Data Model (simplified)

- **users:** user\_id, name, education, study\_status, current\_year, graduation\_date, target\_role, location\_preference
- **user\_skills:** skill\_id, user\_id, skill\_name, level, evidence\_type, confidence
- **user\_projects:** project\_id, user\_id, name, description, technologies, link
- **courses:** course\_id, user\_id, name, description, learning\_outcomes, year, semester, source\_page
- **job\_listings:** job\_id, company, title, role\_family, location, experience\_level, description, original\_url, source, date\_found, posting\_date, retrieval\_status, from\_saved\_run (true if shown from the demo fallback); role\_family is an open label, not a closed two-value enum
- **skill\_demand (computed per run, not a stored dataset):** record\_id, role\_family, skill\_name, listing\_count, total\_listings, demand\_pct, search\_date, source
- **job\_requirements:** requirement\_id, job\_id, skill\_name, requirement\_type (required or preferred)
- **job\_matches:** match\_id, user\_id, job\_id, match\_score, matched, missing, unconfirmed, ranked\_at
- **curriculum\_mappings:** mapping\_id, course\_id, requirement\_id, coverage\_status, confidence, evidence\_excerpt
- **skill\_gaps:** gap\_id, user\_id, job\_id, skill\_name, current\_level, target\_level, priority, reason
- **roadmaps and roadmap\_tasks:** roadmap\_id, user\_id, job\_id, version, phase, title, milestone, status, evidence\_link, est\_duration
- **learning\_links:** link\_id, task\_id, title, url, provider, level, cost, last\_checked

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
| Learning links | Open every suggested link for 3 personas; inject 3 fake URLs | 100% load, >= 90% relevant; all fake URLs removed |
| Validator and retry | Inject 5 unsupported claims | All 5 caught; retry fixes at least some |
| Edge cases | Empty CV, scanned curriculum, dead job URL, search turned off | Clear message, no crash |
| User feedback | 5-8 students rate usefulness and clarity (1-5) | Average >= 4; 2-3 improvements made |

Keep a one-page results table and screenshots for the slides.

## 13. Rubric and Agent-Guide Alignment

### 13.1 Competition rubric

| Criterion (weight) | How CareerRadar addresses it |
| --- | --- |
| Problem Identification and Relevance (20%) | Bounded problem, defined persona, evidence from Career Services and student interviews |
| Innovation and Creativity (20%) | Curriculum-to-industry gap analysis, evidence-first matching, Validator with retry, confidence labels |
| Functionality and Technical Implementation (25%) | End-to-end flow, justified 5-agent design, tool use, error handling, documented tests |
| Practical Application and Potential Impact (20%) | Pilot with XMUM Career Services; low-cost design; works across disciplines, role families and regions rather than one major or market |
| Presentation and Demonstration (15%) | Scripted 10-minute pitch, rehearsed live demo, Q&A preparation |

### 13.2 Google Cloud 'What is an AI agent?' guide

| Guide concept | In CareerRadar AI |
| --- | --- |
| Reasoning | Requirement extraction, requirement-to-course mapping, gap explanation |
| Acting | Web search, scoring tools, link checks, roadmap generation |
| Observing | Reads postings, CV, curriculum and tool results |
| Planning | The Orchestrator workflow graph defines the plan (8.5); Coach orders roadmap phases by prerequisite |
| Collaborating | Orchestrator and four specialist agents (multi-agent system) |
| Self-refining | Validator retry loop; Reassess updates from progress evidence; Coach uses past roadmap versions |
| Persona | Defined per agent (8.1) |
| Memory | Short-term, long-term and episodic (8.2) |
| Tools | Python tools and web search (8.3) |
| Model | LangChain chat model (Gemini or compatible) |
| Proactive behaviour | Reassess flags new postings (7.8) |
| Deployment | LangChain/LangGraph agents on Cloud Run |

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
- Time from CV upload to roadmap (target under 3 minutes)

## 15. Timeline (2 Dec - 16 Dec 2026)

| Dates | Tasks |
| --- | --- |
| 2-3 Dec | Freeze scope and roles; choose permitted search sources (**LinkedIn, Glassdoor, JobStreet, Adzuna, Jooble, official APIs**); repo, database, FastAPI skeleton and React (Vite) app with CV upload page and API connection; contact Career Services |
| 4-5 Dec | CV parsing; live-search prototype (core path); requirement extraction and normalisation |
| 6-7 Dec | Deduplication; match score and ranking; skill-demand and gap-priority tools; save one successful search run as demo fallback |
| 8-9 Dec | Profile Analyst curriculum mode; Career Coach, roadmap and learning links. **Checkpoint 9 Dec** |
| 10-11 Dec | Orchestrator and Validator with retry; finish React screens (ranked jobs, gap view, roadmap) and connect them to the API |
| 12-13 Dec | Run test plan; student feedback session; fix bugs; local build and backup demo video |
| 14 Dec | Slides, optional Word proposal, demo script |
| 15 Dec | Full rehearsal (10-minute pitch + Q&A) |
| **16 Dec** | **Submit** (no changes allowed afterwards) |

**Checkpoint rule (9 Dec):** if the CV -> jobs -> gaps -> roadmap flow does not run end-to-end, use the curriculum feature with one hard-coded sample curriculum only, and run the demo from the saved search run instead of live search.

**Cut order if the schedule slips:** F11 first, then curriculum upload (sample curriculum only), then the F6 demand chart, before touching the core flow. Live search is the core path and is not cut.

## 16. Pitch Outline (10 minutes)

1. Problem and persona (1 min) — show that the problem applies across disciplines and regions
2. Why existing tools fall short (1 min)
3. Solution and agent architecture (2 min)
4. Live demo: CV + curriculum -> ranked jobs -> match details -> gaps with coverage -> roadmap and links -> Validator evidence (4 min)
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
| Live demo failure | Cached results, local fallback, recorded video |
| Scope creep | Frozen features and the cut order in Section 15 |
| API cost overrun | Caching, smaller models, rule-based validation |

## 18. Future Work

Scheduled Early Warning notifications, historical trend comparison (needs saved results from several runs), a standing job dataset for market-wide statistics, deeper localisation (language, local qualifications and licences), more regional job sources and official APIs, scanned or image curricula, assessment-based skill verification, integration with university career services, and employer-side skill taxonomy updates.
