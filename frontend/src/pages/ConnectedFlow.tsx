import { useEffect, useState } from "react";
import { api, storeAccessToken, streamSse, uploadPdf, type ApiError } from "../api/client";
import { PdfDropzone, type SelectedPdfFile } from "../components/PdfDropzone";
import { WorkspaceStepper } from "../components/WorkspaceStepper";

type Skill = { name: string; level: string; evidenceType: string; confidence: string; confirmed: boolean };
type Course = { courseName: string; year: string | null };
type RunEvent = { agent: string; stage: string; status: string; message: string };
type Run = { id: string; status: string; error?: string | null; result?: Record<string, unknown> };
type Job = { id: string; title: string; company: string; location: string; source: string; originalUrl: string; matchScore: number; validationStatus: string };
type Gap = { gapId?: string | null; skill: string; currentLevel: string; targetLevel: string; priority: string; priorityScore: number; gapType: string; demandCitation: string; coverage?: string | null };
type RoadmapTask = { id: string; phase: string; title: string; topic: string; milestone: string; advice: string; estHours: number; estimateSource?: string; status: string; note?: string; evidenceLink?: string | null; findMoreUsed?: boolean; resourceNote?: string; suggestedSearch?: string; links: { id: string; title: string; url: string; source?: string; duration?: string }[] };
type RoadmapPhase = { title: string; objective: string; project: string; milestone: string; estHours: number };
type Roadmap = { id: string; skillName: string; summary: string; totalHours: number; estimateSource?: string; saved: boolean; phases: RoadmapPhase[]; tasks: RoadmapTask[]; draft?: Record<string, unknown> };

function normaliseYear(value: string | null): string | null {
  if (!value) return null;
  const text = String(value).trim();
  const numeric = text.match(/(?:year|yr)?\s*([1-4])\b/i) ?? text.match(/\b([1-4])(?:st|nd|rd|th)\b/i);
  if (numeric) return `Year ${numeric[1]}`;
  const words: Record<string, string> = { first: "1", second: "2", third: "3", fourth: "4" };
  const word = text.toLowerCase().match(/\b(first|second|third|fourth)\b/);
  return word ? `Year ${words[word[1]]}` : null;
}

function normaliseLevel(value: string | null | undefined): string {
  const text = String(value ?? "").trim().toLowerCase();
  if (text.startsWith("adv") || /\b(expert|strong|master|senior|fluent)\b/.test(text)) return "Advanced";
  if (text.startsWith("int") || /\b(proficient|competent|moderate|familiar)\b/.test(text)) return "Intermediate";
  return "Beginner";
}

function normaliseEvidenceType(value: string | null | undefined): string {
  const text = String(value ?? "").trim().toLowerCase();
  if (/\b(project|portfolio|github|capstone|thesis)\b/.test(text)) return "Project evidence";
  if (/\b(self|assessed|claim|stated)\b/.test(text)) return "Self-assessed";
  return "CV mention";
}

function normaliseConfidence(value: string | null | undefined): string {
  const text = String(value ?? "").trim().toLowerCase();
  if (text.startsWith("high") || /\b(strong|clear|explicit)\b/.test(text)) return "High";
  if (text.startsWith("med") || /\b(moderate|partial)\b/.test(text)) return "Medium";
  return "Low";
}

function mapDraft(raw: Record<string, unknown>): Roadmap {
  const phases = (raw.phases as { title: string; objective?: string; project?: string; milestone?: string; estHours?: number; tasks?: Record<string, unknown>[] }[] | undefined) ?? [];
  const tasks = phases.flatMap((phase) => (phase.tasks ?? []).map((task, index) => ({
    id: `${phase.title}-${index}`,
    phase: phase.title,
    title: String(task.title ?? "Study task"),
    topic: String(task.topic ?? phase.title),
    milestone: String(task.milestone ?? phase.milestone ?? ""),
    advice: String(task.exercise ?? task.advice ?? ""),
    estHours: Number(task.estHours ?? 0),
    estimateSource: String(task.estimateSource ?? raw.estimateSource ?? "template_estimate"),
    status: "need_study",
    note: "",
    evidenceLink: null,
    findMoreUsed: false,
    links: ((task.links as Record<string, unknown>[] | undefined) ?? []).map((link, linkIndex) => ({
      id: String(link.id ?? `${index}-${linkIndex}`), title: String(link.title ?? "Learning resource"),
      url: String(link.url ?? ""), source: String(link.source ?? link.provider ?? ""), duration: String(link.duration ?? ""),
    })),
  })));
  return {
    id: "draft", skillName: String(raw.skill ?? ""), summary: String(raw.overview ?? ""),
    totalHours: Number(raw.totalHours ?? raw.total_hours ?? tasks.reduce((sum, task) => sum + task.estHours, 0)),
    saved: false, estimateSource: String(raw.estimateSource ?? "template_estimate"),
    phases: phases.map((phase) => ({ title: phase.title, objective: String(phase.objective ?? ""), project: String(phase.project ?? ""), milestone: String(phase.milestone ?? ""), estHours: Number(phase.estHours ?? 0) })), tasks, draft: raw,
  };
}

function mapSaved(raw: Record<string, unknown>): Roadmap {
  const tasks = (raw.tasks as Record<string, unknown>[] | undefined) ?? [];
  const savedPhases = (raw.phases as Record<string, unknown>[] | undefined) ?? [];
  const phaseNames = [...new Set(tasks.map((task) => String(task.phase ?? "Roadmap")))];
  return {
    id: String(raw.id ?? ""), skillName: String(raw.skillName ?? ""), summary: String(raw.summary ?? ""),
    totalHours: Number(raw.totalHours ?? 0), estimateSource: String(raw.estimateSource ?? "llm_estimate"), saved: true,
    phases: savedPhases.length ? savedPhases.map((phase) => ({ title: String(phase.title ?? ""), objective: String(phase.objective ?? ""), project: String(phase.project ?? ""), milestone: String(phase.milestone ?? ""), estHours: Number(phase.estHours ?? 0) })) : phaseNames.map((title) => { const phaseTasks = tasks.filter((task) => String(task.phase ?? "Roadmap") === title); return { title, objective: String(phaseTasks[0]?.objective ?? ""), project: "", milestone: String(phaseTasks[0]?.milestone ?? ""), estHours: phaseTasks.reduce((sum, task) => sum + Number(task.estHours ?? 0), 0) }; }),
    tasks: tasks.map((task) => ({
      id: String(task.id ?? ""), phase: String(task.phase ?? "Roadmap"), title: String(task.title ?? ""), topic: String(task.topic ?? ""),
      milestone: String(task.milestone ?? ""),
      advice: String(task.advice ?? task.exercise ?? ""), estHours: Number(task.estHours ?? 0), status: String(task.status ?? "need_study"),
      estimateSource: String(task.estimateSource ?? raw.estimateSource ?? "llm_estimate"),
      note: String(task.note ?? ""), evidenceLink: task.evidenceLink ? String(task.evidenceLink) : null,
      findMoreUsed: Boolean(task.findMoreUsed), resourceNote: String(task.resourceNote ?? ""), suggestedSearch: String(task.suggestedSearch ?? ""),
      links: ((task.links as Record<string, unknown>[] | undefined) ?? []).map((link) => ({
        id: String(link.id ?? ""), title: String(link.title ?? ""), url: String(link.url ?? ""), source: String(link.source ?? link.provider ?? ""), duration: String(link.duration ?? ""),
      })),
    })),
  };
}

const card = "rounded-[12px] border border-[var(--color-mist)] bg-white p-6 sm:p-7 space-y-5";
const field = "w-full rounded-[12px] border border-[var(--color-mist)] bg-white px-3.5 py-2.5 text-sm text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ember)]";
const primary = "rounded-[12px] bg-[var(--color-ember)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed";
const ghost = "text-xs font-semibold underline underline-offset-2 text-[var(--color-ember)] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed";

const STEP_LABELS: Record<number, string> = {
  1: "Intake",
  2: "Confirm",
  3: "Ranked jobs",
  4: "Gaps",
  5: "Roadmap",
};

function SectionHeading({ step, title, description, badge }: { step: string; title: string; description?: string; badge?: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--color-ember)]">{step}</p>
        <h2 className="mt-1 text-xl font-semibold tracking-tight text-[var(--color-ink)]">{title}</h2>
        {description && <p className="mt-1 max-w-[62ch] text-sm leading-relaxed text-[var(--color-graphite)]">{description}</p>}
      </div>
      {badge && <span className="shrink-0 rounded-[6px] bg-[var(--color-fog)] px-3 py-1 text-xs font-medium text-[var(--color-graphite)]">{badge}</span>}
    </div>
  );
}

export function ConnectedFlow({ onBack }: { onBack: () => void }) {
  const [cv, setCv] = useState<Record<string, unknown> | null>(null);
  const [cvFile, setCvFile] = useState<SelectedPdfFile | null>(null);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [curriculumFile, setCurriculumFile] = useState<SelectedPdfFile | null>(null);
  const [studyStatus, setStudyStatus] = useState("studying");
  const [currentYear, setCurrentYear] = useState("Year 3");
  const [targetRole, setTargetRole] = useState("");
  const [roleFamily, setRoleFamily] = useState("");
  const [location, setLocation] = useState("");
  const [runId, setRunId] = useState(sessionStorage.getItem("careerradar:runId") ?? "");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [marketMeta, setMarketMeta] = useState<{ provider: string; searchedAt: string; scope: string; sample: number; warnings: string[]; byFixture: boolean } | null>(null);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  useEffect(() => {
    if (!runId) return;
    const stopStream = streamSse(`/runs/${runId}/events`, (message) => {
      try {
        const event = JSON.parse(message.data) as RunEvent;
        setEvents((items) => [...items.slice(-30), event]);
        if (event.status === "failed") setError(event.message);
      } catch {
        setError("Received an unreadable progress event.");
      }
    }, () => {
      void loadJobs(runId);
    }, () => {
      void api<Run>(`/runs/${runId}`).then((run) => {
        if (run.status === "completed" || run.status === "failed") {
          stopStream();
          if (run.status === "completed") void loadJobs(runId);
          else setError(run.error || "Assessment failed.");
        }
      }).catch((reason: Error) => setError(reason.message));
    });
    return stopStream;
  }, [runId]);

  async function loadJobs(id: string) {
    try {
      const result = await api<{ jobs: Job[]; result: Record<string, unknown> }>(`/runs/${id}/jobs`);
      setJobs(result.jobs);
      setActiveStep(3);
      const data = result.result;
      const sample = data.sample as Record<string, unknown> | undefined;
      const validator = data.validator as Record<string, unknown> | undefined;
      setMarketMeta({ provider: String(data.provider ?? "Unknown source"), searchedAt: String(data.searchedAt ?? ""), scope: String(data.searchLocation ?? "Not specified"), sample: Number(sample?.n ?? data.validPostings ?? 0), warnings: Array.isArray(validator?.warnings) ? validator.warnings.map(String) : [], byFixture: Boolean(data.byFixture) });
      setNotice(result.jobs.length ? "Assessment results are ready." : "The assessment completed without jobs. No saved sample matched this target role; configure live search to search it.");
      const savedJobId = sessionStorage.getItem("careerradar:selectedJobId");
      const matchedJob = savedJobId ? result.jobs.find((item) => item.id === savedJobId) : undefined;
      if (matchedJob) {
        setSelectedJob(matchedJob);
        const gapRes = await api<{ gaps: Gap[] }>(`/jobs/${matchedJob.id}/gaps`);
        setGaps(gapRes.gaps);
        setActiveStep(4);
        const savedSkill = sessionStorage.getItem("careerradar:selectedSkill");
        if (savedSkill) {
          try {
            const savedRm = await api<Record<string, unknown>>(`/jobs/${matchedJob.id}/roadmap?skill=${encodeURIComponent(savedSkill)}`);
            setRoadmap(mapSaved(savedRm));
            setActiveStep(5);
          } catch { /* 404 means no saved roadmap yet */ }
        }
      }
    } catch (reason) {
      setError((reason as Error).message);
    }
  }

  async function parseCv(file?: File) {
    if (!file) return;
    setBusy(true); setError("");
    try {
      const parsed = await uploadPdf<Record<string, unknown>>("/uploads/cv", file);
      setCv(parsed);
      setSkills((((parsed.skills as Skill[] | undefined) ?? []).map((skill) => ({
        ...skill,
        level: normaliseLevel(skill.level),
        evidenceType: normaliseEvidenceType(skill.evidenceType),
        confidence: normaliseConfidence(skill.confidence),
      }))));
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function parseCurriculum(file?: File) {
    if (!file) return;
    setBusy(true); setError("");
    try {
      const parsed = await uploadPdf<{ courses: Course[] }>("/uploads/curriculum", file);
      setCourses((parsed.courses ?? []).map((course) => ({ ...course, year: normaliseYear(course.year) })));
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  function handleCvChange(file: SelectedPdfFile | null) {
    setCvFile(file);
    if (!file) {
      setCv(null);
      setSkills([]);
      return;
    }
    if (file.file) void parseCv(file.file);
  }

  function handleCurriculumChange(file: SelectedPdfFile | null) {
    setCurriculumFile(file);
    if (!file) {
      setCourses([]);
      return;
    }
    if (file.file) void parseCurriculum(file.file);
  }

  async function confirmAndRun() {
    if (!cv || !skills.length || !targetRole.trim() || !location.trim()) {
      setError("Upload a CV, confirm at least one skill, and enter a target role and location."); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const user = await api<{ id: string; accessToken: string }>("/users", { method: "POST", body: JSON.stringify({
        name: String(cv.name || "CareerRadar user"), studyStatus, currentYear: studyStatus === "studying" ? currentYear : null,
        targetRole, roleFamily: (roleFamily.trim() || targetRole).slice(0, 64), locationPreference: location,
        skills: skills.filter((skill) => skill.name.trim()).map((skill) => ({
          ...skill,
          level: normaliseLevel(skill.level),
          evidenceType: normaliseEvidenceType(skill.evidenceType),
          confidence: normaliseConfidence(skill.confidence),
          confirmed: true,
        })),
        courses: courses.map((course) => ({ courseName: course.courseName, year: course.year })),
      }) });
      storeAccessToken(user.accessToken);
      sessionStorage.setItem("careerradar:userId", user.id);
      await api(`/users/${user.id}/confirm`, { method: "POST", body: JSON.stringify({ profile: true, curriculum: courses.length > 0 }) });
      const run = await api<Run>(`/users/${user.id}/target-role`, { method: "POST", body: JSON.stringify({ targetRole, roleFamily: (roleFamily.trim() || targetRole).slice(0, 64), locationPreference: location, startAssessment: true }) });
      if (!run?.id) throw new Error("The backend did not return an assessment run.");
      setRunId(run.id); sessionStorage.setItem("careerradar:runId", run.id);
      setActiveStep(3);
      setNotice("Assessment started. Progress will appear below.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function chooseJob(job: Job) {
    setSelectedJob(job); setRoadmap(null); setError("");
    sessionStorage.setItem("careerradar:selectedJobId", job.id);
    sessionStorage.removeItem("careerradar:selectedSkill");
    try {
      const ownerId = sessionStorage.getItem("careerradar:userId");
      if (!ownerId) throw new Error("The profile session has expired. Start a new assessment.");
      await api(`/users/${ownerId}/target-job`, { method: "POST", body: JSON.stringify({ jobId: job.id }) });
      const result = await api<{ gaps: Gap[] }>(`/jobs/${job.id}/gaps`); setGaps(result.gaps);
      setActiveStep(4);
    }
    catch (reason) { setError((reason as Error).message); }
  }

  async function generateRoadmap(gap: Gap) {
    if (!selectedJob) return;
    setBusy(true); setError("");
    try {
      const draft = await api<Record<string, unknown>>(`/jobs/${selectedJob.id}/roadmap`, { method: "POST", body: JSON.stringify({ skillName: gap.skill }) });
      setRoadmap(mapDraft(draft));
      setActiveStep(5);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function loadSavedRoadmap(gap: Gap) {
    if (!selectedJob) return;
    setBusy(true); setError("");
    try {
      const saved = await api<Record<string, unknown>>(`/jobs/${selectedJob.id}/roadmap?skill=${encodeURIComponent(gap.skill)}`);
      sessionStorage.setItem("careerradar:selectedSkill", gap.skill);
      setRoadmap(mapSaved(saved)); setNotice("Loaded the saved roadmap.");
      setActiveStep(5);
    } catch (reason) {
      const apiError = reason as ApiError;
      if (apiError.status === 404) setNotice("No saved roadmap exists for this skill and job yet.");
      else setError(apiError.message);
    } finally { setBusy(false); }
  }

  async function saveRoadmap(replace = false) {
    if (!selectedJob || !roadmap) return;
    setBusy(true); setError("");
    try {
      if (!roadmap.draft) throw new Error("This roadmap draft is no longer available. Generate it again.");
      await api(`/jobs/${selectedJob.id}/roadmap/save`, { method: "POST", body: JSON.stringify({ skillName: roadmap.skillName, draft: roadmap.draft, replace }) });
      const saved = await api<Record<string, unknown>>(`/jobs/${selectedJob.id}/roadmap?skill=${encodeURIComponent(roadmap.skillName)}`);
      sessionStorage.setItem("careerradar:selectedSkill", roadmap.skillName);
      setRoadmap(mapSaved(saved)); setNotice("Roadmap saved.");
    } catch (reason) {
      const apiError = reason as ApiError;
      if (apiError.status === 409 && !replace && window.confirm("A saved roadmap already exists. Replace it with this draft?")) {
        await saveRoadmap(true);
      } else setError(apiError.message);
    } finally { setBusy(false); }
  }

  async function markTask(task: RoadmapTask, marking: string) {
    if (!roadmap) return;
    try {
      const updated = await api<{ task: RoadmapTask; totalHours: number }>(`/roadmaps/${roadmap.id}/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify({ marking }) });
      setRoadmap((current) => current ? { ...current, totalHours: updated.totalHours, tasks: current.tasks.map((item) => item.id === task.id ? updated.task : item) } : current);
    } catch (reason) { setError((reason as Error).message); }
  }

  async function updateTaskDetails(task: RoadmapTask, values: { note?: string; evidenceLink?: string | null }) {
    if (!roadmap?.saved) return;
    try {
      const updated = await api<{ task: RoadmapTask; totalHours: number }>(`/roadmaps/${roadmap.id}/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(values) });
      setRoadmap((current) => current ? { ...current, totalHours: updated.totalHours, tasks: current.tasks.map((item) => item.id === task.id ? updated.task : item) } : current);
    } catch (reason) { setError((reason as Error).message); }
  }

  async function findMore(task: RoadmapTask) {
    if (!roadmap?.saved) return;
    try {
      const result = await api<{ links: RoadmapTask["links"]; findMoreUsed: boolean; resourceNote: string; suggestedSearch: string }>(`/roadmaps/${roadmap.id}/tasks/${task.id}/find-more`, { method: "POST" });
      setRoadmap((current) => current ? { ...current, tasks: current.tasks.map((item) => item.id === task.id ? { ...item, links: result.links, findMoreUsed: result.findMoreUsed, resourceNote: result.resourceNote, suggestedSearch: result.suggestedSearch } : item) } : current);
    } catch (reason) { setError((reason as Error).message); }
  }

  const hasSkill = skills.some((skill) => skill.name.trim());
  const coursesComplete = courses.every((course) => course.courseName.trim() && course.year);
  const canRun = Boolean(cv) && hasSkill && Boolean(targetRole.trim()) && Boolean(location.trim()) && coursesComplete;
  const stepCopy = {
    1: { title: "Intake & Academic Context", description: "Upload your CV and optional university curriculum, then add your study status and target role." },
    2: { title: "Profile & Evidence Review", description: "Review the skills and course details Gemini extracted before analysis begins." },
    3: { title: "Ranked Job Matches", description: "Review the strongest verified matches for your role and location." },
    4: { title: "Skill Gap Analysis", description: "Choose a skill gap to understand what to learn next." },
    5: { title: "Personalized Roadmap", description: "Follow a focused plan for the selected skill gap." },
  }[activeStep];

  function navigateStep(step: 1 | 2 | 3 | 4 | 5) {
    const available = step === 1 || (step === 2 && Boolean(cv)) ||
      (step === 3 && Boolean(runId)) || (step === 4 && Boolean(selectedJob && gaps.length)) ||
      (step === 5 && Boolean(roadmap));
    if (available) setActiveStep(step);
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-fog)" }}>
      <WorkspaceStepper currentStep={activeStep} onNavigateStep={navigateStep} onBackHome={onBack} />

      <main className="flex-1 py-10 sm:py-14">
        <div className="mx-auto max-w-[1060px] px-5 sm:px-8 space-y-6">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
              Step 0{activeStep} · {STEP_LABELS[activeStep]}
            </p>
            <h1
              className="text-3xl sm:text-4xl font-semibold leading-[1.15]"
              style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}
            >
              {stepCopy.title}
            </h1>
            <p className="text-base leading-relaxed max-w-[58ch]" style={{ color: "var(--color-graphite)" }}>
              {stepCopy.description}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[12px] border px-4 py-3 text-sm"
              style={{
                backgroundColor: "var(--color-danger-50)",
                borderColor: "var(--color-danger-100)",
                color: "var(--color-danger)",
              }}
            >
              {error}
            </div>
          )}
          {notice && (
            <div
              role="status"
              className="rounded-[12px] border px-4 py-3 text-sm"
              style={{
                backgroundColor: "var(--color-positive-50)",
                borderColor: "var(--color-positive-100)",
                color: "var(--color-positive)",
              }}
            >
              {notice}
            </div>
          )}

          {activeStep === 1 && <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            <div
              className="rounded-[12px] p-6 sm:p-7 flex flex-col justify-between gap-4 border"
              style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
            >
              <PdfDropzone
                label="Upload CV"
                kind="cv"
                required
                helperText="We extract your skills, projects, and education for your review."
                value={cvFile}
                onChange={handleCvChange}
              />
              <p className="text-xs leading-relaxed" style={{ color: "var(--color-pewter)" }}>
                Processed for your session only. Never stored permanently or shared.
              </p>
            </div>

            <div
              className="rounded-[12px] p-6 sm:p-7 flex flex-col justify-between gap-4 border"
              style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
            >
              <PdfDropzone
                label="University Curriculum"
                kind="curriculum"
                helperText="Text-based PDF. Extracts course titles and the year each course is taught."
                value={curriculumFile}
                onChange={handleCurriculumChange}
              />
              <p className="text-xs leading-relaxed" style={{ color: "var(--color-pewter)" }}>
                {courses.length > 0
                  ? `${courses.length} course titles extracted. Review the taught year before starting.`
                  : "Optional. Adds course coverage so future coursework is not treated as a gap."}
              </p>
            </div>
          </div>}

          {activeStep === 1 && busy && (
            <p className="text-xs font-medium" style={{ color: "var(--color-graphite)" }}>
              Reading your document with Gemini…
            </p>
          )}

          {activeStep === 2 && cv && (
            <section className={card}>
              <SectionHeading
                step="Review"
                title="Extracted skills"
                description="Review what Gemini extracted. Confirm only the skills you can actually demonstrate."
                badge={`${skills.length} found`}
              />
              <div className="space-y-2">
                {skills.map((skill, index) => (
                  <div
                    key={`${skill.name}-${index}`}
                    className="flex flex-wrap items-center gap-2 rounded-[10px] border p-2"
                    style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                  >
                    <div className="flex-1 min-w-0">
                      <input
                        className={field}
                        value={skill.name}
                        aria-label="Skill name"
                        placeholder="Skill name"
                        onChange={(e) => setSkills((items) => items.map((item, i) => i === index ? { ...item, name: e.target.value } : item))}
                      />
                    </div>
                    <select
                      className="shrink-0 w-[9rem] rounded-[8px] border border-[var(--color-mist)] bg-white px-3 py-2 text-sm text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ember)]"
                      aria-label="Skill level"
                      value={skill.level}
                      onChange={(e) => setSkills((items) => items.map((item, i) => i === index ? { ...item, level: e.target.value } : item))}
                    >
                      <option>Beginner</option>
                      <option>Intermediate</option>
                      <option>Advanced</option>
                    </select>
                    <button
                      type="button"
                      className="rounded-[8px] px-2.5 py-2 text-xs font-medium text-[var(--color-pewter)] hover:text-[var(--color-ember)] transition-colors"
                      onClick={() => setSkills((items) => items.filter((_, i) => i !== index))}
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className={ghost}
                onClick={() => setSkills((items) => [...items, { name: "", level: "Beginner", evidenceType: "Self-assessed", confidence: "Low", confirmed: true }])}
              >
                + Add skill
              </button>
            </section>
          )}

          {activeStep === 2 && courses.length > 0 && (
            <section className={card}>
              <SectionHeading
                step="Review"
                title="Extracted courses"
                description="Each course is matched to the year it is taught. Correct any year the parser missed."
                badge={`${courses.length} courses`}
              />
              <div className="space-y-2">
                {courses.map((course, index) => (
                  <div
                    key={`${course.courseName}-${index}`}
                    className="flex flex-wrap items-center gap-2 rounded-[10px] border p-2"
                    style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                  >
                    <div className="flex-1 min-w-0">
                      <input
                        className={field}
                        value={course.courseName}
                        aria-label="Course name"
                        placeholder="Course name"
                        onChange={(e) => setCourses((items) => items.map((item, i) => i === index ? { ...item, courseName: e.target.value } : item))}
                      />
                    </div>
                    <select
                      className="shrink-0 w-[8rem] rounded-[8px] border border-[var(--color-mist)] bg-white px-3 py-2 text-sm text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-ember)]"
                      aria-label="Course year"
                      value={course.year ?? ""}
                      onChange={(e) => setCourses((items) => items.map((item, i) => i === index ? { ...item, year: e.target.value || null } : item))}
                    >
                      <option value="">Select year</option>
                      {[1, 2, 3, 4].map((year) => (
                        <option key={year} value={`Year ${year}`}>Year {year}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="rounded-[8px] px-2.5 py-2 text-xs font-medium text-[var(--color-pewter)] hover:text-[var(--color-ember)] transition-colors"
                      onClick={() => setCourses((items) => items.filter((_, i) => i !== index))}
                    >
                      Hapus
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                className={ghost}
                onClick={() => setCourses((items) => [...items, { courseName: "", year: null }])}
              >
                + Add course
              </button>
            </section>
          )}

          {activeStep === 1 && <section
            className="rounded-[12px] overflow-hidden border"
            style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
          >
            <div className="h-0.5 w-full" style={{ backgroundColor: "var(--color-fog)" }}>
              <div
                className="h-full transition-all duration-300"
                style={{ width: canRun ? "100%" : "35%", backgroundColor: "var(--color-ember)" }}
              />
            </div>
            <div className="p-6 sm:p-8 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                <div className="space-y-3">
                  <span className="block text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                    Academic Status
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        { id: "studying", label: "Currently Studying" },
                        { id: "graduated", label: "Graduated" },
                      ] as const
                    ).map((option) => {
                      const active = studyStatus === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setStudyStatus(option.id)}
                          className="rounded-[12px] px-3.5 py-2.5 text-sm font-medium border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
                          style={{
                            backgroundColor: active ? "var(--color-carbon)" : "var(--color-fog)",
                            borderColor: active ? "var(--color-carbon)" : "var(--color-mist)",
                            color: active ? "var(--color-paper)" : "var(--color-ink)",
                            outlineColor: "var(--color-ember)",
                          }}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>

                  {studyStatus === "studying" && (
                    <div className="grid grid-cols-4 gap-2 pt-1">
                      {(["Year 1", "Year 2", "Year 3", "Year 4"] as const).map((year) => {
                        const active = currentYear === year;
                        return (
                          <button
                            key={year}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setCurrentYear(year)}
                            className="rounded-[12px] py-2 text-xs font-semibold border transition-colors cursor-pointer"
                            style={{
                              backgroundColor: active ? "rgba(255, 89, 0, 0.1)" : "var(--color-paper)",
                              borderColor: active ? "var(--color-ember)" : "var(--color-mist)",
                              color: active ? "var(--color-ember)" : "var(--color-graphite)",
                            }}
                          >
                            {year}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="live-target-role" className="text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                      Target Role
                    </label>
                    <span className="text-xs" style={{ color: "var(--color-pewter)" }}>
                      Required · Any major or field
                    </span>
                  </div>
                  <input
                    id="live-target-role"
                    type="text"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    placeholder="e.g. UX Designer, Financial Analyst, AI Engineer"
                    className={field}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={roleFamily}
                      onChange={(e) => setRoleFamily(e.target.value)}
                      placeholder="Role family (optional)"
                      className={field}
                    />
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Country, city, or remote"
                      className={field}
                    />
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: "var(--color-pewter)" }}>
                    Location is required so the ranked jobs come from the market you care about.
                  </p>
                </div>
              </div>

              <div className="pt-5 border-t flex flex-wrap items-center justify-between gap-3" style={{ borderColor: "var(--color-mist)" }}>
                <span className="text-xs font-medium" style={{ color: cv ? "var(--color-ink)" : "var(--color-pewter)" }}>
                  {cv ? "Your documents are ready for review." : "Upload a CV to continue. Curriculum is optional."}
                </span>
                <button type="button" className={primary} disabled={busy || !cv} onClick={() => setActiveStep(2)}>
                  Continue to profile review
                </button>
              </div>
            </div>
          </section>}

          {activeStep === 2 && (
            <section className={card}>
              <SectionHeading step="Confirm" title="Confirm your profile" description="Check the extracted details, then run your assessment." />
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <p><span className="font-semibold">Target role</span><br />{targetRole || "Not set"}</p>
                <p><span className="font-semibold">Location</span><br />{location || "Not set"}</p>
                <p><span className="font-semibold">Study status</span><br />{studyStatus === "studying" ? `Currently studying · ${currentYear}` : "Graduated"}</p>
                {roleFamily && <p><span className="font-semibold">Role family</span><br />{roleFamily}</p>}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4" style={{ borderColor: "var(--color-mist)" }}>
                <button type="button" className={ghost} onClick={() => setActiveStep(1)}>Back to intake</button>
                <button type="button" className={primary} disabled={busy || !canRun} onClick={() => void confirmAndRun()}>
                  {busy ? "Working…" : "Confirm profile and run assessment"}
                </button>
              </div>
            </section>
          )}

          {activeStep === 3 && events.length > 0 && (
            <section className={card}>
              <SectionHeading
                step="Step 2"
                title="Assessment progress"
                description="Each agent reports what it finished before the next stage starts."
                badge={`${events.length} updates`}
              />
              <ol className="space-y-2.5">
                {events.map((event, index) => (
                  <li
                    key={`${event.stage}-${index}`}
                    className="flex gap-3 rounded-[12px] border p-3.5 text-sm"
                    style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                  >
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: "var(--color-ember)" }} aria-hidden="true" />
                    <p className="min-w-0">
                      <strong style={{ color: "var(--color-ink)" }}>{event.agent}</strong>
                      <span style={{ color: "var(--color-graphite)" }}> · {event.stage}</span>
                      <br />
                      <span className="text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>{event.message}</span>
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {activeStep === 3 && marketMeta && (
            <section className={card}>
              <SectionHeading
                step="Step 3"
                title="Ranked jobs"
                description={`${marketMeta.byFixture ? "Static demo sample; not live or verified" : marketMeta.provider} · retrieved ${marketMeta.searchedAt || "date unavailable"} · scope: ${marketMeta.scope}`}
                badge={`${jobs.length} matches`}
              />
              <p className="text-xs" style={{ color: "var(--color-pewter)" }}>
                Sample N={marketMeta.sample}. Match scores measure skill overlap against job requirements, not hiring probability.
              </p>
              {marketMeta.warnings.map((warning, index) => (
                <p
                  key={index}
                  className="rounded-[12px] border px-3 py-2 text-xs"
                  style={{
                    backgroundColor: "var(--color-warning-50)",
                    borderColor: "var(--color-warning-100)",
                    color: "var(--color-warning)",
                  }}
                >
                  {warning}
                </p>
              ))}
              {jobs.length > 0 ? (
                <div className="space-y-2">
                  {jobs.map((job) => (
                    <article
                      key={job.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border p-4"
                      style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                    >
                      <div className="min-w-0">
                        <a
                          className="text-sm font-semibold underline underline-offset-2 hover:text-[var(--color-ember)]"
                          style={{ color: "var(--color-ink)" }}
                          href={job.originalUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {job.title}
                        </a>
                        <p className="mt-1 text-xs" style={{ color: "var(--color-graphite)" }}>
                          {job.company} · {job.location} · {job.validationStatus}
                        </p>
                      </div>
                      <button className={primary} onClick={() => void chooseJob(job)}>
                        View gaps · {job.matchScore}%
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="text-sm" style={{ color: "var(--color-graphite)" }}>
                  No matched jobs yet. The assessment finished without postings for this role; configure
                  live search to widen the market.
                </p>
              )}
            </section>
          )}

          {activeStep === 4 && !!gaps.length && (
            <section className={card}>
              <SectionHeading
                step="Step 4"
                title={`Skill gaps · ${selectedJob?.title ?? "selected job"}`}
                description="Priorities are deterministic: demand, your current level, and whether the course is taught later."
                badge={`${gaps.length} gaps`}
              />
              <div className="space-y-2">
                {gaps.map((gap) => (
                  <article
                    key={gap.gapId || gap.skill}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-[12px] border p-4"
                    style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm" style={{ color: "var(--color-ink)" }}>{gap.skill}</strong>
                        <span
                          className="rounded-[6px] px-2 py-0.5 text-[11px] font-semibold"
                          style={{ backgroundColor: "var(--color-paper)", color: "var(--color-ember)" }}
                        >
                          {gap.priority}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                        {gap.gapType} · {gap.currentLevel} → {gap.targetLevel} · {gap.demandCitation}
                      </p>
                      {gap.coverage && (
                        <p className="mt-1 text-xs" style={{ color: "var(--color-pewter)" }}>{gap.coverage}</p>
                      )}
                    </div>
                    {gap.gapType !== "scheduled" && (
                      <div className="flex flex-wrap gap-2">
                        <button className={primary} disabled={busy} onClick={() => void generateRoadmap(gap)}>
                          Generate draft
                        </button>
                        <button
                          type="button"
                          className="rounded-[12px] border bg-white px-3.5 py-2.5 text-xs font-semibold transition-colors hover:border-[var(--color-ember)] disabled:opacity-45 cursor-pointer"
                          style={{ borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
                          disabled={busy}
                          onClick={() => void loadSavedRoadmap(gap)}
                        >
                          View saved
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          {activeStep === 5 && roadmap && (
            <section className={card}>
              <SectionHeading
                step="Step 5"
                title={`${roadmap.skillName} roadmap`}
                description={`${roadmap.summary} · ${roadmap.totalHours} estimated hours (${roadmap.estimateSource === "template_estimate" ? "template estimate" : "LLM estimate"})`}
                badge={roadmap.saved ? "Saved" : "Draft"}
              />
              {!roadmap.saved && (
                <p
                  className="rounded-[12px] border px-3 py-2 text-xs"
                  style={{
                    backgroundColor: "var(--color-warning-50)",
                    borderColor: "var(--color-warning-100)",
                    color: "var(--color-warning)",
                  }}
                >
                  Draft only; it is not saved yet.
                </p>
              )}
              <div className="space-y-4">
                {roadmap.phases.map((phase) => (
                  <div
                    key={phase.title}
                    className="space-y-3 rounded-[12px] border p-4"
                    style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                  >
                    <div>
                      <h3 className="text-sm font-semibold" style={{ color: "var(--color-ink)" }}>{phase.title}</h3>
                      {phase.objective && (
                        <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>Objective: {phase.objective}</p>
                      )}
                      {phase.project && (
                        <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>Project: {phase.project}</p>
                      )}
                      {phase.milestone && (
                        <p className="mt-1 text-xs" style={{ color: "var(--color-graphite)" }}>Milestone: {phase.milestone}</p>
                      )}
                      <p className="mt-1 text-xs" style={{ color: "var(--color-pewter)" }}>
                        Phase estimate: {phase.estHours} hours ({roadmap.estimateSource === "template_estimate" ? "template estimate" : "LLM estimate"})
                      </p>
                    </div>

                    <div className="space-y-2">
                      {roadmap.tasks.filter((task) => task.phase === phase.title).map((task) => (
                        <article
                          key={task.id || task.title}
                          className="rounded-[12px] border bg-white p-4"
                          style={{ borderColor: "var(--color-mist)" }}
                        >
                          <strong className="text-sm" style={{ color: "var(--color-ink)" }}>{task.title}</strong>
                          <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--color-graphite)" }}>{task.topic}</p>
                          {task.advice && (
                            <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>{task.advice}</p>
                          )}
                          {task.milestone && (
                            <p className="mt-1 text-xs" style={{ color: "var(--color-graphite)" }}>Milestone: {task.milestone}</p>
                          )}
                          <p className="mt-1 text-xs" style={{ color: "var(--color-pewter)" }}>
                            {task.estHours} hours ({task.estimateSource === "template_estimate" ? "template estimate" : "LLM estimate"})
                          </p>

                          {!!(task.links ?? []).length && (
                            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                              {(task.links ?? []).map((link) => (
                                <a
                                  key={link.id || link.url}
                                  className="text-xs font-medium underline underline-offset-2"
                                  style={{ color: "var(--color-ember)" }}
                                  href={link.url}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {link.title}{link.source ? ` (${link.source})` : ""}
                                </a>
                              ))}
                            </div>
                          )}

                          {roadmap.saved && (
                            <div className="mt-3 space-y-2.5 border-t pt-3" style={{ borderColor: "var(--color-mist)" }}>
                              <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                                <button type="button" className={ghost} onClick={() => void markTask(task, "already_know")}>I already know this</button>
                                <button type="button" className={ghost} onClick={() => void markTask(task, "not_sure")}>Not sure</button>
                                <button type="button" className={ghost} onClick={() => void markTask(task, "need_study")}>I need to study this / undo</button>
                                <button type="button" className={ghost} disabled={task.findMoreUsed} onClick={() => void findMore(task)}>
                                  {task.findMoreUsed ? "Find more used" : "Find more resources"}
                                </button>
                              </div>
                              <input
                                className={field}
                                defaultValue={task.evidenceLink ?? ""}
                                placeholder="Project or evidence link"
                                onBlur={(e) => {
                                  if (e.target.value !== (task.evidenceLink ?? "")) void updateTaskDetails(task, { evidenceLink: e.target.value || null });
                                }}
                              />
                              <textarea
                                className={field}
                                defaultValue={task.note ?? ""}
                                placeholder="Note"
                                onBlur={(e) => {
                                  if (e.target.value !== (task.note ?? "")) void updateTaskDetails(task, { note: e.target.value });
                                }}
                              />
                              {task.resourceNote && (
                                <p className="text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>{task.resourceNote}</p>
                              )}
                              {task.suggestedSearch && (
                                <p className="text-xs" style={{ color: "var(--color-graphite)" }}>Suggested search: {task.suggestedSearch}</p>
                              )}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {!roadmap.saved && (
                <div className="flex flex-wrap items-center gap-3">
                  <button className={primary} disabled={busy} onClick={() => void saveRoadmap()}>Save roadmap</button>
                  <button
                    type="button"
                    className="text-sm font-medium underline underline-offset-2 cursor-pointer hover:text-[var(--color-ember)]"
                    style={{ color: "var(--color-graphite)" }}
                    onClick={() => setRoadmap(null)}
                  >
                    Discard
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
