import { useEffect, useState } from "react";
import { api, sseUrl, uploadPdf, type ApiError } from "../api/client";

type Skill = { name: string; level: string; evidenceType: string; confidence: string; confirmed: boolean };
type Course = { courseName: string; year: string | null };
type RunEvent = { agent: string; stage: string; status: string; message: string };
type Run = { id: string; status: string; error?: string | null; result?: Record<string, unknown> };
type Job = { id: string; title: string; company: string; location: string; source: string; originalUrl: string; matchScore: number; validationStatus: string };
type Gap = { gapId?: string | null; skill: string; currentLevel: string; targetLevel: string; priority: string; priorityScore: number; gapType: string; demandCitation: string; coverage?: string | null };
type RoadmapTask = { id: string; title: string; topic: string; advice: string; estHours: number; status: string; note?: string; evidenceLink?: string | null; findMoreUsed?: boolean; resourceNote?: string; suggestedSearch?: string; links: { id: string; title: string; url: string; source?: string; duration?: string }[] };
type Roadmap = { id: string; skillName: string; summary: string; totalHours: number; estimateSource?: string; saved: boolean; tasks: RoadmapTask[]; draft?: Record<string, unknown> };

function mapDraft(raw: Record<string, unknown>): Roadmap {
  const phases = (raw.phases as { title: string; tasks?: Record<string, unknown>[] }[] | undefined) ?? [];
  const tasks = phases.flatMap((phase) => (phase.tasks ?? []).map((task, index) => ({
    id: `${phase.title}-${index}`,
    title: String(task.title ?? "Study task"),
    topic: String(task.topic ?? phase.title),
    advice: String(task.exercise ?? task.advice ?? ""),
    estHours: Number(task.estHours ?? 0),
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
    saved: false, estimateSource: String(raw.estimateSource ?? "template_estimate"), tasks, draft: raw,
  };
}

function mapSaved(raw: Record<string, unknown>): Roadmap {
  const tasks = (raw.tasks as Record<string, unknown>[] | undefined) ?? [];
  return {
    id: String(raw.id ?? ""), skillName: String(raw.skillName ?? ""), summary: String(raw.summary ?? ""),
    totalHours: Number(raw.totalHours ?? 0), saved: true,
    tasks: tasks.map((task) => ({
      id: String(task.id ?? ""), title: String(task.title ?? ""), topic: String(task.topic ?? ""),
      advice: String(task.advice ?? task.exercise ?? ""), estHours: Number(task.estHours ?? 0), status: String(task.status ?? "need_study"),
      note: String(task.note ?? ""), evidenceLink: task.evidenceLink ? String(task.evidenceLink) : null,
      findMoreUsed: Boolean(task.findMoreUsed), resourceNote: String(task.resourceNote ?? ""), suggestedSearch: String(task.suggestedSearch ?? ""),
      links: ((task.links as Record<string, unknown>[] | undefined) ?? []).map((link) => ({
        id: String(link.id ?? ""), title: String(link.title ?? ""), url: String(link.url ?? ""), source: String(link.source ?? link.provider ?? ""), duration: String(link.duration ?? ""),
      })),
    })),
  };
}

const card = "rounded-xl border border-[var(--color-mist)] bg-white p-5 space-y-4";
const field = "w-full rounded-lg border border-[var(--color-mist)] bg-white px-3 py-2 text-sm";
const primary = "rounded-lg bg-[var(--color-ember)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";

export function ConnectedFlow({ onBack }: { onBack: () => void }) {
  const [cv, setCv] = useState<Record<string, unknown> | null>(null);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [studyStatus, setStudyStatus] = useState("studying");
  const [currentYear, setCurrentYear] = useState("Year 3");
  const [targetRole, setTargetRole] = useState("");
  const [location, setLocation] = useState("");
  const [runId, setRunId] = useState(sessionStorage.getItem("careerradar:runId") ?? "");
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [gaps, setGaps] = useState<Gap[]>([]);
  const [roadmap, setRoadmap] = useState<Roadmap | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!runId) return;
    const source = new EventSource(sseUrl(`/runs/${runId}/events`));
    source.addEventListener("progress", (message) => {
      try {
        const event = JSON.parse((message as MessageEvent).data) as RunEvent;
        setEvents((items) => [...items.slice(-30), event]);
        if (event.status === "failed") setError(event.message);
      } catch {
        setError("Received an unreadable progress event.");
      }
    });
    source.addEventListener("done", () => {
      source.close();
      void loadJobs(runId);
    });
    source.onerror = () => {
      // Native EventSource reconnects and sends Last-Event-ID automatically.
      void api<Run>(`/runs/${runId}`).then((run) => {
        if (run.status === "completed" || run.status === "failed") {
          source.close();
          if (run.status === "completed") void loadJobs(runId);
          else setError(run.error || "Assessment failed.");
        }
      }).catch((reason: Error) => setError(reason.message));
    };
    return () => source.close();
  }, [runId]);

  async function loadJobs(id: string) {
    try {
      const result = await api<{ jobs: Job[] }>(`/runs/${id}/jobs`);
      setJobs(result.jobs);
      setNotice(result.jobs.length ? "Assessment results are ready." : "The assessment completed without jobs.");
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
      setSkills((parsed.skills as Skill[] | undefined) ?? []);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function parseCurriculum(file?: File) {
    if (!file) return;
    setBusy(true); setError("");
    try {
      const parsed = await uploadPdf<{ courses: Course[] }>("/uploads/curriculum", file);
      setCourses((parsed.courses ?? []).map((course) => ({ ...course, year: course.year || null })));
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function confirmAndRun() {
    if (!cv || !skills.length || !targetRole.trim() || !location.trim()) {
      setError("Upload a CV, confirm at least one skill, and enter a target role and location."); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const user = await api<{ id: string }>("/users", { method: "POST", body: JSON.stringify({
        name: String(cv.name || "CareerRadar user"), studyStatus, currentYear: studyStatus === "studying" ? currentYear : null,
        targetRole, roleFamily: targetRole.slice(0, 64), locationPreference: location,
        skills: skills.filter((skill) => skill.name.trim()).map((skill) => ({ ...skill, confirmed: true })),
        courses: courses.map((course) => ({ courseName: course.courseName, year: course.year })),
      }) });
      sessionStorage.setItem("careerradar:userId", user.id);
      await api(`/users/${user.id}/confirm`, { method: "POST", body: JSON.stringify({ profile: true, curriculum: courses.length > 0 }) });
      const run = await api<Run>(`/users/${user.id}/target-role`, { method: "POST", body: JSON.stringify({ targetRole, roleFamily: targetRole.slice(0, 64), locationPreference: location, startAssessment: true }) });
      if (!run?.id) throw new Error("The backend did not return an assessment run.");
      setRunId(run.id); sessionStorage.setItem("careerradar:runId", run.id);
      setNotice("Assessment started. Progress will appear below.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function chooseJob(job: Job) {
    setSelectedJob(job); setRoadmap(null); setError("");
    try {
      const ownerId = sessionStorage.getItem("careerradar:userId");
      if (!ownerId) throw new Error("The profile session has expired. Start a new assessment.");
      await api(`/users/${ownerId}/target-job`, { method: "POST", body: JSON.stringify({ jobId: job.id }) });
      const result = await api<{ gaps: Gap[] }>(`/jobs/${job.id}/gaps`); setGaps(result.gaps);
    }
    catch (reason) { setError((reason as Error).message); }
  }

  async function generateRoadmap(gap: Gap) {
    if (!selectedJob) return;
    setBusy(true); setError("");
    try {
      const draft = await api<Record<string, unknown>>(`/jobs/${selectedJob.id}/roadmap`, { method: "POST", body: JSON.stringify({ skillName: gap.skill }) });
      setRoadmap(mapDraft(draft));
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  async function saveRoadmap(replace = false) {
    if (!selectedJob || !roadmap) return;
    setBusy(true); setError("");
    try {
      if (!roadmap.draft) throw new Error("This roadmap draft is no longer available. Generate it again.");
      await api(`/jobs/${selectedJob.id}/roadmap/save`, { method: "POST", body: JSON.stringify({ skillName: roadmap.skillName, draft: roadmap.draft, replace }) });
      const saved = await api<Record<string, unknown>>(`/jobs/${selectedJob.id}/roadmap?skill=${encodeURIComponent(roadmap.skillName)}`);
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

  return <main className="min-h-screen bg-[var(--color-paper)] px-5 py-10">
    <div className="mx-auto max-w-4xl space-y-6">
      <button className="text-sm underline" onClick={onBack}>Back</button>
      <header><p className="text-xs uppercase tracking-wider text-[var(--color-ember)]">Live backend flow</p><h1 className="text-3xl font-semibold">Career assessment</h1><p className="mt-2 text-sm text-slate-600">Uploads go to FastAPI. Assessment scores and roadmap facts come from the backend.</p></header>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {notice && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      <section className={card}>
        <h2 className="font-semibold">1. Upload and review</h2>
        <label className="block text-sm">CV PDF<input className="mt-2 block" type="file" accept="application/pdf,.pdf" onChange={(e) => void parseCv(e.target.files?.[0])} /></label>
        <label className="block text-sm">Curriculum PDF (optional)<input className="mt-2 block" type="file" accept="application/pdf,.pdf" onChange={(e) => void parseCurriculum(e.target.files?.[0])} /></label>
        {cv && <>
          <p className="text-sm">Parsed {String(cv.filename)} · {skills.length} skills · {courses.length} courses</p>
          <div className="space-y-2">{skills.map((skill, index) => <div key={`${skill.name}-${index}`} className="grid grid-cols-1 gap-2 sm:grid-cols-3"><input className={field} value={skill.name} aria-label="Skill name" onChange={(e) => setSkills((items) => items.map((item, i) => i === index ? { ...item, name: e.target.value } : item))} /><select className={field} value={skill.level} onChange={(e) => setSkills((items) => items.map((item, i) => i === index ? { ...item, level: e.target.value } : item))}><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select><button className="text-left text-xs underline" onClick={() => setSkills((items) => items.filter((_, i) => i !== index))}>Remove skill</button></div>)}</div>
          <button className="text-sm underline" onClick={() => setSkills((items) => [...items, { name: "", level: "Beginner", evidenceType: "Self-assessed", confidence: "Low", confirmed: true }])}>Add skill</button>
          {courses.length > 0 && <div className="space-y-2"><h3 className="text-sm font-medium">Review extracted courses and taught year</h3>{courses.map((course, index) => <div key={`${course.courseName}-${index}`} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_9rem_auto]"><input className={field} value={course.courseName} aria-label="Course name" onChange={(e) => setCourses((items) => items.map((item, i) => i === index ? { ...item, courseName: e.target.value } : item))} /><select className={field} aria-label="Course year" value={course.year ?? ""} onChange={(e) => setCourses((items) => items.map((item, i) => i === index ? { ...item, year: e.target.value || null } : item))}><option value="">Select year</option>{[1,2,3,4].map((year) => <option key={year}>Year {year}</option>)}</select><button className="text-left text-xs underline" onClick={() => setCourses((items) => items.filter((_, i) => i !== index))}>Remove</button></div>)}</div>}
          <button className="text-sm underline" onClick={() => setCourses((items) => [...items, { courseName: "", year: null }])}>Add course</button>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><select className={field} value={studyStatus} onChange={(e) => setStudyStatus(e.target.value)}><option value="studying">Currently studying</option><option value="graduated">Graduated</option></select>{studyStatus === "studying" && <select className={field} value={currentYear} onChange={(e) => setCurrentYear(e.target.value)}>{[1,2,3,4].map((year) => <option key={year}>Year {year}</option>)}</select>}<input className={field} placeholder="Target role" value={targetRole} onChange={(e) => setTargetRole(e.target.value)} /><input className={field} placeholder="Country, city, region, worldwide or remote" value={location} onChange={(e) => setLocation(e.target.value)} /></div>
          <button className={primary} disabled={busy || courses.some((course) => !course.courseName.trim() || !course.year) || !skills.some((skill) => skill.name.trim())} onClick={() => void confirmAndRun()}>{busy ? "Working…" : "Confirm profile and run assessment"}</button>
        </>}
      </section>
      {!!events.length && <section className={card}><h2 className="font-semibold">2. Assessment progress</h2><ol className="space-y-2 text-sm">{events.map((event, index) => <li key={`${event.stage}-${index}`}><strong>{event.agent}</strong> · {event.stage}: {event.message}</li>)}</ol></section>}
      {!!jobs.length && <section className={card}><h2 className="font-semibold">3. Ranked jobs</h2><ul className="space-y-3">{jobs.map((job) => <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"><div><a className="font-medium underline" href={job.originalUrl} target="_blank" rel="noreferrer">{job.title}</a><p className="text-xs text-slate-600">{job.company} · {job.location} · {job.validationStatus}</p></div><button className={primary} onClick={() => void chooseJob(job)}>View gaps · {job.matchScore}%</button></li>)}</ul></section>}
      {!!gaps.length && <section className={card}><h2 className="font-semibold">4. Skill gaps · {selectedJob?.title}</h2><ul className="space-y-3">{gaps.map((gap) => <li key={gap.gapId || gap.skill} className="flex flex-wrap items-center justify-between gap-2 border-b pb-3"><div><strong>{gap.skill}</strong><p className="text-xs text-slate-600">{gap.gapType} · {gap.priority} · {gap.demandCitation}</p></div>{gap.gapType !== "scheduled" && <button className={primary} disabled={busy} onClick={() => void generateRoadmap(gap)}>Show roadmap</button>}</li>)}</ul></section>}
      {roadmap && <section className={card}><h2 className="font-semibold">5. {roadmap.skillName} roadmap</h2><p className="text-sm">{roadmap.summary} · {roadmap.totalHours} estimated hours</p>{!roadmap.saved && <p className="text-xs text-amber-800">{roadmap.estimateSource === "template_estimate" ? "Template estimate" : "LLM estimate"}; this draft is not saved.</p>}<div className="space-y-4">{roadmap.tasks?.map((task) => <article key={task.id || task.title} className="rounded-lg border p-3"><strong>{task.title}</strong><p className="text-sm">{task.topic}</p><p className="mt-1 text-sm text-slate-600">{task.advice}</p><p className="text-xs">{task.estHours} estimated hours</p>{task.links?.map((link) => <a key={link.id || link.url} className="mr-3 text-xs underline" href={link.url} target="_blank" rel="noreferrer">{link.title} {link.source ? `(${link.source})` : ""}</a>)}{roadmap.saved && <><div className="mt-2 flex flex-wrap gap-2"><button className="text-xs underline" onClick={() => void markTask(task, "already_know")}>I already know this</button><button className="text-xs underline" onClick={() => void markTask(task, "not_sure")}>Not sure</button><button className="text-xs underline" onClick={() => void markTask(task, "need_study")}>I need to study this / undo</button><button className="text-xs underline" disabled={task.findMoreUsed} onClick={() => void findMore(task)}>{task.findMoreUsed ? "Find more used" : "Find more resources"}</button></div><input className={`${field} mt-2`} defaultValue={task.evidenceLink ?? ""} placeholder="Project or evidence link" onBlur={(e) => { if (e.target.value !== (task.evidenceLink ?? "")) void updateTaskDetails(task, { evidenceLink: e.target.value || null }); }} /><textarea className={field} defaultValue={task.note ?? ""} placeholder="Note" onBlur={(e) => { if (e.target.value !== (task.note ?? "")) void updateTaskDetails(task, { note: e.target.value }); }} />{task.resourceNote && <p className="text-xs text-slate-600">{task.resourceNote}</p>}{task.suggestedSearch && <p className="text-xs">Suggested search: {task.suggestedSearch}</p>}</>}</article>)}</div>{!roadmap.saved && <div className="flex gap-2"><button className={primary} disabled={busy} onClick={() => void saveRoadmap()}>Save roadmap</button><button className="text-sm underline" onClick={() => setRoadmap(null)}>Discard</button></div>}</section>}
    </div>
  </main>;
}
