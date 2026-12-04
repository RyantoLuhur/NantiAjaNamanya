import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type ApiError } from "../api/client";
import { StatusBadge } from "../components/StatusBadge";
import { WorkspaceStepper } from "../components/WorkspaceStepper";
import { ROADMAP_TASKS } from "../data/previewData";
import type {
  RoadmapLink,
  RoadmapPhaseItem,
  RoadmapTaskItem,
  SkillRoadmapState,
} from "../types/assessment";

interface RoadmapPageProps {
  jobId: string;
  skillName: string;
  liveMode: boolean;
  jobTitleHint?: string;
  companyHint?: string;
  onNavigateStep: (step: 1 | 2 | 3 | 4 | 5) => void;
  onBackToGaps: () => void;
  onBackHome: () => void;
  onReassess?: () => void;
  reassessBusy?: boolean;
}

const DONE_STATUSES = new Set(["completed_self_reported", "completed_evidence_linked"]);

function estimateLabel(source?: string): string {
  return source === "template_estimate" ? "template estimate" : "LLM estimate";
}

function statusLabel(status: string): string {
  if (status === "completed_evidence_linked") return "Completed (evidence linked)";
  if (status === "completed_self_reported") return "Already known (self-reported)";
  if (status === "in_progress") return "Not sure / in progress";
  return "Needs study";
}

function statusTone(status: string): "positive" | "warning" | "danger" | "neutral" | "brand" {
  if (status === "completed_evidence_linked") return "positive";
  if (status === "completed_self_reported") return "neutral";
  if (status === "in_progress") return "warning";
  return "brand";
}

function nodeColors(status: string): { bg: string; border: string; text: string } {
  if (status === "completed_evidence_linked") {
    return {
      bg: "var(--color-positive-50)",
      border: "var(--color-positive)",
      text: "var(--color-positive)",
    };
  }
  if (status === "completed_self_reported") {
    return {
      bg: "var(--color-fog)",
      border: "var(--color-mist)",
      text: "var(--color-graphite)",
    };
  }
  if (status === "in_progress") {
    return {
      bg: "var(--color-warning-50)",
      border: "var(--color-warning)",
      text: "var(--color-warning)",
    };
  }
  return {
    bg: "var(--color-paper)",
    border: "var(--color-ember)",
    text: "var(--color-ink)",
  };
}

function mapLink(raw: Record<string, unknown>, fallbackId: string): RoadmapLink {
  return {
    id: String(raw.id ?? fallbackId),
    title: String(raw.title ?? "Learning resource"),
    url: String(raw.url ?? ""),
    provider: raw.provider ? String(raw.provider) : null,
    level: raw.level ? String(raw.level) : null,
    cost: raw.cost ? String(raw.cost) : null,
    kind: raw.kind ? String(raw.kind) : null,
    source: raw.source ? String(raw.source) : null,
    duration: raw.duration ? String(raw.duration) : null,
    lastChecked: raw.lastChecked ? String(raw.lastChecked) : null,
    checked: Boolean(raw.checked ?? true),
  };
}

function mapDraftToState(raw: Record<string, unknown>): SkillRoadmapState {
  const rawPhases = (raw.phases as Record<string, unknown>[] | undefined) ?? [];
  const tasks: RoadmapTaskItem[] = [];
  const phases: RoadmapPhaseItem[] = rawPhases.map((phase, pIdx) => {
    const phaseTitle = String(phase.title ?? `Phase ${pIdx + 1}`);
    const rawTasks = (phase.tasks as Record<string, unknown>[] | undefined) ?? [];
    rawTasks.forEach((task, tIdx) => {
      const links = ((task.links as Record<string, unknown>[] | undefined) ?? []).map((l, lIdx) =>
        mapLink(l, `${pIdx}-${tIdx}-${lIdx}`),
      );
      tasks.push({
        id: `draft-${pIdx}-${tIdx}`,
        gapId: String(task.gapId ?? raw.gapId ?? ""),
        prerequisiteGapId: String(task.prerequisiteGapId ?? ""),
        phase: phaseTitle,
        orderIndex: tasks.length,
        title: String(task.title ?? "Study task"),
        topic: String(task.topic ?? phaseTitle),
        exercise: String(task.exercise ?? ""),
        taskType: tasks.length === 0 ? "prerequisite" : "target_skill",
        isPrerequisite: tasks.length === 0,
        status: "not_started",
        currentLevel: String(raw.currentLevel ?? "None"),
        targetLevel: String(raw.targetLevel ?? "Beginner"),
        priority: String(raw.priority ?? "Medium"),
        curriculumStatus: raw.coverage ? String(raw.coverage) : null,
        objective: String(task.topic ?? phase.objective ?? ""),
        milestone: String(task.milestone ?? phase.milestone ?? ""),
        advice: String(task.advice ?? task.exercise ?? ""),
        estDuration: String(task.estDuration ?? `${Number(task.estHours ?? 0)} hours`),
        estHours: Number(task.estHours ?? 0),
        estimateSource: String(task.estimateSource ?? raw.estimateSource ?? "template_estimate"),
        evidenceLink: null,
        note: "",
        findMoreUsed: false,
        resourceNote: String(task.resourceNote ?? ""),
        suggestedSearch: String(task.suggestedSearch ?? ""),
        links,
      });
    });
    return {
      title: phaseTitle,
      objective: String(phase.objective ?? ""),
      project: String(phase.project ?? ""),
      milestone: String(phase.milestone ?? ""),
      estHours: Number(phase.estHours ?? 0),
    };
  });

  return {
    id: "draft",
    saved: false,
    jobId: String(raw.jobId ?? ""),
    jobTitle: String(raw.jobTitle ?? ""),
    company: String(raw.company ?? ""),
    skillName: String(raw.skill ?? ""),
    currentLevel: String(raw.currentLevel ?? "None"),
    targetLevel: String(raw.targetLevel ?? "Beginner"),
    priority: String(raw.priority ?? "Medium"),
    demandCitation: String(raw.demandCitation ?? ""),
    coverage: raw.coverage ? String(raw.coverage) : null,
    summary: String(raw.overview ?? ""),
    fitNote: String(raw.fitNote ?? ""),
    totalHours: Number(raw.totalHours ?? tasks.reduce((s, t) => s + t.estHours, 0)),
    estimateSource: String(raw.estimateSource ?? "template_estimate"),
    source: String(raw.source ?? "template"),
    confidence: String(raw.confidence ?? "Medium"),
    warnings: Array.isArray(raw.warnings) ? raw.warnings.map(String) : [],
    phases,
    tasks,
    rawDraft: raw,
  };
}

function mapSavedToState(raw: Record<string, unknown>): SkillRoadmapState {
  const rawTasks = (raw.tasks as Record<string, unknown>[] | undefined) ?? [];
  const rawPhases = (raw.phases as Record<string, unknown>[] | undefined) ?? [];
  const tasks: RoadmapTaskItem[] = rawTasks.map((task, idx) => ({
    id: String(task.id ?? `task-${idx}`),
    gapId: task.gapId ? String(task.gapId) : null,
    prerequisiteGapId: task.prerequisiteGapId ? String(task.prerequisiteGapId) : null,
    phase: String(task.phase ?? "Roadmap"),
    orderIndex: Number(task.orderIndex ?? idx),
    title: String(task.title ?? ""),
    topic: String(task.topic ?? ""),
    exercise: String(task.exercise ?? ""),
    taskType: String(task.taskType ?? (task.isPrerequisite ? "prerequisite" : "target_skill")),
    isPrerequisite: Boolean(task.isPrerequisite),
    status: String(task.status ?? "not_started"),
    currentLevel: task.currentLevel ? String(task.currentLevel) : null,
    targetLevel: task.targetLevel ? String(task.targetLevel) : null,
    priority: task.priority ? String(task.priority) : null,
    curriculumStatus: task.curriculumStatus ? String(task.curriculumStatus) : null,
    objective: String(task.objective ?? ""),
    milestone: String(task.milestone ?? ""),
    advice: String(task.advice ?? ""),
    estDuration: task.estDuration ? String(task.estDuration) : null,
    estHours: Number(task.estHours ?? 0),
    estimateSource: String(task.estimateSource ?? raw.estimateSource ?? "llm_estimate"),
    evidenceLink: task.evidenceLink ? String(task.evidenceLink) : null,
    note: String(task.note ?? ""),
    findMoreUsed: Boolean(task.findMoreUsed),
    resourceNote: String(task.resourceNote ?? ""),
    suggestedSearch: String(task.suggestedSearch ?? ""),
    links: ((task.links as Record<string, unknown>[] | undefined) ?? []).map((l, lIdx) =>
      mapLink(l, `${idx}-${lIdx}`),
    ),
  }));

  const phaseNames = [...new Set(tasks.map((t) => t.phase))];
  const phases: RoadmapPhaseItem[] = rawPhases.length
    ? rawPhases.map((p) => ({
        title: String(p.title ?? ""),
        objective: String(p.objective ?? ""),
        project: String(p.project ?? ""),
        milestone: String(p.milestone ?? ""),
        estHours: Number(p.estHours ?? 0),
      }))
    : phaseNames.map((title) => {
        const pt = tasks.filter((t) => t.phase === title);
        return {
          title,
          objective: pt[0]?.objective ?? "",
          project: "",
          milestone: pt[0]?.milestone ?? "",
          estHours: pt.reduce((s, t) => s + t.estHours, 0),
        };
      });

  const firstTask = tasks[0];
  return {
    id: String(raw.id ?? ""),
    saved: true,
    version: Number(raw.version ?? 1),
    jobId: String(raw.jobId ?? ""),
    jobTitle: String(raw.jobTitle ?? ""),
    company: String(raw.company ?? ""),
    skillName: String(raw.skillName ?? ""),
    currentLevel: firstTask?.currentLevel ?? "None",
    targetLevel: firstTask?.targetLevel ?? "Beginner",
    priority: firstTask?.priority ?? "Medium",
    demandCitation: "",
    coverage: firstTask?.curriculumStatus ?? null,
    summary: String(raw.summary ?? ""),
    changeNote: String(raw.changeNote ?? ""),
    totalHours: Number(raw.totalHours ?? 0),
    hoursPerWeek: raw.hoursPerWeek != null ? Number(raw.hoursPerWeek) : null,
    targetDate: raw.targetDate ? String(raw.targetDate) : null,
    estimateSource: String(raw.estimateSource ?? "llm_estimate"),
    source: raw.model ? "llm" : "template",
    phases,
    tasks,
  };
}

function buildDemoDraft(jobId: string, skillName: string, jobTitle?: string, company?: string): SkillRoadmapState {
  const matched =
    ROADMAP_TASKS.find((t) => t.title.toLowerCase().includes(skillName.toLowerCase())) ??
    ROADMAP_TASKS[0];
  const baseLinks: RoadmapLink[] = (matched?.links ?? []).map((l, idx) => ({
    id: `demo-link-${idx}`,
    title: l.title,
    url: "https://docs.python.org/3/",
    provider: l.provider,
    level: "Beginner",
    cost: "Free",
    kind: l.meta.toLowerCase().includes("video") ? "video" : "article",
    source: l.meta,
    checked: true,
  }));

  const phases: RoadmapPhaseItem[] = [
    {
      title: `Phase 1 · ${skillName} Foundations`,
      objective: `Build core mental models and syntax for ${skillName}.`,
      project: `Mini ${skillName} sandbox exercise`,
      milestone: `Complete 5 foundational ${skillName} exercises without notes.`,
      estHours: 4,
    },
    {
      title: `Phase 2 · Guided ${skillName} Practice`,
      objective: `Apply ${skillName} to realistic workflows required for ${jobTitle || "the target role"}.`,
      project: `Guided ${skillName} workflow notebook or repo`,
      milestone: `Solve an end-to-end scenario and document edge cases.`,
      estHours: 6,
    },
    {
      title: `Phase 3 · Portfolio Project & Proof`,
      objective: `Ship a small public artifact demonstrating ${skillName} proficiency.`,
      project: matched?.milestone ?? `Public ${skillName} portfolio project with README`,
      milestone: `Publish repo + short README and link it as evidence.`,
      estHours: 5,
    },
  ];

  const tasks: RoadmapTaskItem[] = [
    {
      id: "demo-task-1",
      phase: phases[0].title,
      orderIndex: 0,
      title: `${skillName} core concepts & setup`,
      topic: `Core concepts, terminology, and local setup for ${skillName}`,
      exercise: `Set up a clean workspace and run 3 starter examples.`,
      taskType: "prerequisite",
      isPrerequisite: true,
      status: "not_started",
      currentLevel: "None",
      targetLevel: "Intermediate",
      priority: "High",
      objective: phases[0].objective,
      milestone: phases[0].milestone,
      advice: `Start with fundamentals before jumping to frameworks. This topic underpins the rest of your ${skillName} roadmap.`,
      estHours: 4,
      estimateSource: "template_estimate",
      links: baseLinks.slice(0, 3),
    },
    {
      id: "demo-task-2",
      phase: phases[1].title,
      orderIndex: 1,
      title: `${skillName} applied patterns`,
      topic: `Common patterns and debugging workflows in ${skillName}`,
      exercise: `Build a small feature using ${skillName} and write 2 sanity checks.`,
      taskType: "target_skill",
      isPrerequisite: false,
      status: "not_started",
      currentLevel: "None",
      targetLevel: "Intermediate",
      priority: "High",
      objective: phases[1].objective,
      milestone: phases[1].milestone,
      advice: matched?.advice ?? `Focus on practical patterns employers ask for in ${jobTitle || "entry-level"} postings.`,
      estHours: 6,
      estimateSource: "template_estimate",
      links: baseLinks.slice(0, 5),
    },
    {
      id: "demo-task-3",
      phase: phases[2].title,
      orderIndex: 2,
      title: `Publish ${skillName} proof artifact`,
      topic: `Package your work with a clear README and measurable result`,
      exercise: `Push your project to GitHub and paste the link below.`,
      taskType: "target_skill",
      isPrerequisite: false,
      status: "not_started",
      currentLevel: "None",
      targetLevel: "Intermediate",
      priority: "High",
      objective: phases[2].objective,
      milestone: phases[2].milestone,
      advice: `Linking a real project turns self-reported progress into evidence-linked progress for Reassess.`,
      estHours: 5,
      estimateSource: "template_estimate",
      links: baseLinks.slice(0, 2),
    },
  ];

  return {
    id: "demo-draft",
    saved: false,
    jobId,
    jobTitle: jobTitle || "Target Role",
    company: company || "Demo Company",
    skillName,
    currentLevel: "None",
    targetLevel: "Intermediate",
    priority: "High",
    demandCitation: "Demo sample estimate",
    summary: `3-phase learning plan for ${skillName} (demo preview).`,
    fitNote: "Demo mode: hour figures are template estimates, not measured time.",
    totalHours: 15,
    estimateSource: "template_estimate",
    source: "template",
    phases,
    tasks,
  };
}

export function RoadmapPage({
  jobId,
  skillName,
  liveMode,
  jobTitleHint,
  companyHint,
  onNavigateStep,
  onBackToGaps,
  onBackHome,
  onReassess,
  reassessBusy = false,
}: RoadmapPageProps) {
  const [roadmap, setRoadmap] = useState<SkillRoadmapState | null>(null);
  const [savedBackup, setSavedBackup] = useState<SkillRoadmapState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [showCompleted, setShowCompleted] = useState(false);
  const [hoursPerWeek, setHoursPerWeek] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [modalNote, setModalNote] = useState("");
  const [modalLink, setModalLink] = useState("");
  const [modalBusy, setModalBusy] = useState(false);
  const modalRef = useRef<HTMLDivElement | null>(null);

  const activeTask = useMemo(
    () => roadmap?.tasks.find((t) => t.id === activeTaskId) ?? null,
    [roadmap, activeTaskId],
  );

  const loadOrGenerate = useCallback(async () => {
    if (!jobId || !skillName) {
      setError("Select a skill gap first to open its roadmap.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    setConfirmReplace(false);

    if (!liveMode) {
      setRoadmap(buildDemoDraft(jobId, skillName, jobTitleHint, companyHint));
      setLoading(false);
      return;
    }

    try {
      const saved = await api<Record<string, unknown>>(
        `/jobs/${encodeURIComponent(jobId)}/roadmap?skill=${encodeURIComponent(skillName)}`,
      );
      const mapped = mapSavedToState(saved);
      setRoadmap(mapped);
      setSavedBackup(mapped);
      if (mapped.hoursPerWeek) setHoursPerWeek(String(mapped.hoursPerWeek));
      if (mapped.targetDate) setTargetDate(mapped.targetDate);
    } catch (reason) {
      const apiErr = reason as ApiError;
      if (apiErr.status !== 404) {
        setError(apiErr.message);
        setLoading(false);
        return;
      }
      try {
        const draft = await api<Record<string, unknown>>(
          `/jobs/${encodeURIComponent(jobId)}/roadmap`,
          {
            method: "POST",
            body: JSON.stringify({ skillName }),
          },
        );
        setRoadmap(mapDraftToState(draft));
        setSavedBackup(null);
      } catch (genErr) {
        setError((genErr as Error).message);
      }
    } finally {
      setLoading(false);
    }
  }, [jobId, skillName, liveMode, jobTitleHint, companyHint]);

  useEffect(() => {
    void loadOrGenerate();
  }, [loadOrGenerate]);

  useEffect(() => {
    if (!activeTask) return;
    setModalNote(activeTask.note ?? "");
    setModalLink(activeTask.evidenceLink ?? "");
    const prevFocus = document.activeElement as HTMLElement | null;
    modalRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveTaskId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      prevFocus?.focus?.();
    };
  }, [activeTaskId, activeTask?.id]);

  const regenerateDraft = async () => {
    if (!liveMode) {
      setRoadmap(buildDemoDraft(jobId, skillName, jobTitleHint, companyHint));
      setNotice("Regenerated demo draft.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setConfirmReplace(false);
    try {
      const parsedHours = hoursPerWeek.trim() ? Number(hoursPerWeek) : undefined;
      const draft = await api<Record<string, unknown>>(
        `/jobs/${encodeURIComponent(jobId)}/roadmap`,
        {
          method: "POST",
          body: JSON.stringify({
            skillName,
            hoursPerWeek: parsedHours && parsedHours > 0 ? parsedHours : undefined,
            targetDate: targetDate.trim() || undefined,
          }),
        },
      );
      if (roadmap?.saved) setSavedBackup(roadmap);
      setRoadmap(mapDraftToState(draft));
      setNotice("Generated a new draft. Your saved roadmap stays unchanged until you save.");
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async (replace = false) => {
    if (!roadmap) return;
    if (!liveMode) {
      setRoadmap({ ...roadmap, saved: true, id: "demo-saved" });
      setNotice("Saved in demo preview.");
      return;
    }
    if (!roadmap.rawDraft) {
      setError("This roadmap is already saved.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const parsedHours = hoursPerWeek.trim() ? Number(hoursPerWeek) : undefined;
      await api(`/jobs/${encodeURIComponent(jobId)}/roadmap/save`, {
        method: "POST",
        body: JSON.stringify({
          skillName: roadmap.skillName || skillName,
          draft: roadmap.rawDraft,
          replace,
          hoursPerWeek: parsedHours && parsedHours > 0 ? parsedHours : undefined,
          targetDate: targetDate.trim() || undefined,
        }),
      });
      const saved = await api<Record<string, unknown>>(
        `/jobs/${encodeURIComponent(jobId)}/roadmap?skill=${encodeURIComponent(skillName)}`,
      );
      const mapped = mapSavedToState(saved);
      setRoadmap(mapped);
      setSavedBackup(mapped);
      setConfirmReplace(false);
      setNotice("Roadmap saved to your profile.");
    } catch (reason) {
      const apiErr = reason as ApiError;
      if (apiErr.status === 409 && !replace) {
        setConfirmReplace(true);
      } else {
        setError(apiErr.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const discardDraft = () => {
    if (savedBackup && !roadmap?.saved) {
      setRoadmap(savedBackup);
      setConfirmReplace(false);
      setNotice("Draft discarded; restored your saved roadmap.");
      return;
    }
    onBackToGaps();
  };

  const updateTask = async (
    task: RoadmapTaskItem,
    payload: { marking?: string; note?: string; evidenceLink?: string | null },
  ) => {
    if (!roadmap) return;
    if (!liveMode || !roadmap.saved) {
      // Local update in demo mode (or unsaved draft preview)
      const nextStatus =
        payload.evidenceLink && payload.evidenceLink.trim()
          ? "completed_evidence_linked"
          : payload.marking === "already_know"
            ? "completed_self_reported"
            : payload.marking === "not_sure"
              ? "in_progress"
              : payload.marking === "need_study"
                ? "not_started"
                : task.status;
      setRoadmap((prev) => {
        if (!prev) return prev;
        const tasks = prev.tasks.map((t) =>
          t.id === task.id
            ? {
                ...t,
                status: nextStatus,
                note: payload.note ?? t.note,
                evidenceLink:
                  payload.evidenceLink !== undefined ? payload.evidenceLink : t.evidenceLink,
              }
            : t,
        );
        const totalHours = tasks
          .filter((t) => !DONE_STATUSES.has(t.status))
          .reduce((sum, t) => sum + t.estHours, 0);
        return { ...prev, tasks, totalHours };
      });
      return;
    }

    setModalBusy(true);
    setError("");
    try {
      const res = await api<{
        changeNote: string;
        summary: string;
        totalHours: number;
        task: Record<string, unknown>;
      }>(`/roadmaps/${roadmap.id}/tasks/${task.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const updatedTask: RoadmapTaskItem = {
        ...task,
        status: String(res.task.status ?? task.status),
        note: String(res.task.note ?? ""),
        evidenceLink: res.task.evidenceLink ? String(res.task.evidenceLink) : null,
      };
      setRoadmap((prev) =>
        prev
          ? {
              ...prev,
              totalHours: res.totalHours,
              summary: res.summary,
              changeNote: res.changeNote,
              tasks: prev.tasks.map((t) => (t.id === task.id ? updatedTask : t)),
            }
          : prev,
      );
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setModalBusy(false);
    }
  };

  const findMore = async (task: RoadmapTaskItem) => {
    if (!roadmap?.saved || !liveMode) return;
    setModalBusy(true);
    setError("");
    try {
      const res = await api<{
        links: Record<string, unknown>[];
        findMoreUsed: boolean;
        resourceNote: string;
        suggestedSearch: string;
      }>(`/roadmaps/${roadmap.id}/tasks/${task.id}/find-more`, { method: "POST" });
      const added = res.links.map((l, idx) => mapLink(l, `more-${idx}`));
      setRoadmap((prev) =>
        prev
          ? {
              ...prev,
              tasks: prev.tasks.map((t) =>
                t.id === task.id
                  ? {
                      ...t,
                      links: [...t.links, ...added].slice(0, 5),
                      findMoreUsed: res.findMoreUsed,
                      resourceNote: res.resourceNote,
                      suggestedSearch: res.suggestedSearch,
                    }
                  : t,
              ),
            }
          : prev,
      );
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setModalBusy(false);
    }
  };

  // Prerequisite check (PRD 7.6): if user marks a dependent task "I need to study this"
  // while an earlier prerequisite task is marked "already known", suggest re-checking it.
  const prerequisiteWarning = useMemo(() => {
    if (!roadmap) return "";
    const firstPrereq = roadmap.tasks.find(
      (t) => t.isPrerequisite && t.status === "completed_self_reported",
    );
    const needsStudyAfter = roadmap.tasks.find(
      (t) => !t.isPrerequisite && t.status === "not_started",
    );
    if (firstPrereq && needsStudyAfter) {
      return `Coach note: You marked “${firstPrereq.title}” as already known, while “${needsStudyAfter.title}” still needs study. Consider re-checking that prerequisite if you hit blockers.`;
    }
    return "";
  }, [roadmap]);

  const hasEvidenceLinked = useMemo(
    () => Boolean(roadmap?.tasks.some((t) => t.status === "completed_evidence_linked")),
    [roadmap],
  );

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-warm-fog)" }}>
      <WorkspaceStepper currentStep={5} onNavigateStep={onNavigateStep} onBackHome={onBackHome} />

      <main className="flex-1 pt-10 pb-14 sm:pt-14 sm:pb-20">
        <div className="max-w-[1120px] mx-auto px-5 sm:px-8 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                Step 05 · Skill Roadmap
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight" style={{ color: "var(--color-ink)" }}>
                {roadmap?.skillName || skillName}
              </h1>
              <p className="text-sm" style={{ color: "var(--color-graphite)" }}>
                For <strong style={{ color: "var(--color-ink)" }}>{roadmap?.jobTitle || jobTitleHint || "Selected role"}</strong>
                {(roadmap?.company || companyHint) ? ` · ${roadmap?.company || companyHint}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBackToGaps}
                className="rounded-[12px] border px-4 py-2 text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
              >
                ← Back to Gaps
              </button>
              {liveMode && onReassess && (
                <button
                  type="button"
                  disabled={reassessBusy}
                  onClick={onReassess}
                  className="rounded-[12px] border px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: hasEvidenceLinked ? "var(--color-ember)" : "var(--color-paper)",
                    borderColor: hasEvidenceLinked ? "var(--color-ember)" : "var(--color-mist)",
                    color: hasEvidenceLinked ? "var(--color-paper)" : "var(--color-ink)",
                  }}
                >
                  {reassessBusy ? "Reassessing…" : "Reassess"}
                </button>
              )}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[12px] border px-4 py-3 text-sm"
              style={{ backgroundColor: "var(--color-danger-50)", borderColor: "var(--color-danger-100)", color: "var(--color-danger)" }}
            >
              {error}
            </div>
          )}
          {notice && (
            <div
              role="status"
              className="rounded-[12px] border px-4 py-3 text-sm"
              style={{ backgroundColor: "var(--color-positive-50)", borderColor: "var(--color-positive-100)", color: "var(--color-positive)" }}
            >
              {notice}
            </div>
          )}

          {loading ? (
            <div className="rounded-[12px] border bg-white p-8 text-sm" style={{ borderColor: "var(--color-mist)", color: "var(--color-graphite)" }}>
              Generating your focused roadmap for {skillName}…
            </div>
          ) : roadmap && (
            <>
              {/* Fallback & Draft Notices */}
              {roadmap.source === "template" && (
                <div
                  className="rounded-[12px] border px-4 py-3 text-xs leading-relaxed"
                  style={{ backgroundColor: "var(--color-warning-50)", borderColor: "var(--color-warning-100)", color: "var(--color-warning)" }}
                >
                  <strong>Fallback roadmap:</strong> No LLM key is configured, so this plan uses the deterministic template ({estimateLabel(roadmap.estimateSource)}). Hour figures are planning estimates, not measured time.
                </div>
              )}

              {!roadmap.saved && (
                <div
                  className="rounded-[12px] border px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
                >
                  <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                    <strong style={{ color: "var(--color-ink)" }}>Draft only:</strong> Nothing is saved to the database until you click Save.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveDraft(false)}
                      className="rounded-[12px] px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                      style={{ backgroundColor: "var(--color-ember)" }}
                    >
                      Save to my roadmap
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void regenerateDraft()}
                      className="rounded-[12px] border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                      style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
                    >
                      Regenerate
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={discardDraft}
                      className="px-3 py-2 text-xs font-medium underline underline-offset-2 cursor-pointer"
                      style={{ color: "var(--color-graphite)" }}
                    >
                      Discard
                    </button>
                  </div>
                </div>
              )}

              {confirmReplace && (
                <div
                  className="rounded-[12px] border px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  style={{ backgroundColor: "var(--color-warning-50)", borderColor: "var(--color-warning-100)" }}
                >
                  <p className="text-xs font-medium" style={{ color: "var(--color-warning)" }}>
                    A saved roadmap already exists for {roadmap.skillName}. Replace it with this draft?
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveDraft(true)}
                      className="rounded-[10px] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      style={{ backgroundColor: "var(--color-ember)" }}
                    >
                      Confirm replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReplace(false)}
                      className="px-3 py-1.5 text-xs font-medium cursor-pointer"
                      style={{ color: "var(--color-graphite)" }}
                    >
                      Keep existing
                    </button>
                  </div>
                </div>
              )}

              {/* Summary, Time Fit & Controls */}
              <section className="rounded-[12px] border bg-white p-6 space-y-4" style={{ borderColor: "var(--color-mist)" }}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={roadmap.saved ? "positive" : "warning"}>
                        {roadmap.saved ? `Saved v${roadmap.version ?? 1}` : "Draft"}
                      </StatusBadge>
                      <StatusBadge tone={roadmap.priority === "High" ? "danger" : "warning"}>
                        {`${roadmap.priority} priority`}
                      </StatusBadge>
                      {roadmap.coverage && <StatusBadge tone="neutral">{roadmap.coverage}</StatusBadge>}
                    </div>
                    <p className="text-sm leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                      {roadmap.currentLevel} → {roadmap.targetLevel}
                      {roadmap.demandCitation ? ` · ${roadmap.demandCitation}` : ""}
                    </p>
                    <p className="text-xs font-medium" style={{ color: "var(--color-ink)" }}>
                      Remaining: {roadmap.totalHours} estimated hours ({estimateLabel(roadmap.estimateSource)})
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewMode("list")}
                      className="rounded-[10px] border px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: viewMode === "list" ? "var(--color-carbon)" : "var(--color-paper)",
                        borderColor: viewMode === "list" ? "var(--color-carbon)" : "var(--color-mist)",
                        color: viewMode === "list" ? "var(--color-paper)" : "var(--color-ink)",
                      }}
                    >
                      Roadmap list
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("map")}
                      className="rounded-[10px] border px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: viewMode === "map" ? "var(--color-carbon)" : "var(--color-paper)",
                        borderColor: viewMode === "map" ? "var(--color-carbon)" : "var(--color-mist)",
                        color: viewMode === "map" ? "var(--color-paper)" : "var(--color-ink)",
                      }}
                    >
                      Learning map
                    </button>
                  </div>
                </div>

                {/* Optional Time Fit */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t items-end" style={{ borderColor: "var(--color-mist)" }}>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: "var(--color-graphite)" }}>
                      Study hours / week (optional)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={80}
                      value={hoursPerWeek}
                      onChange={(e) => setHoursPerWeek(e.target.value)}
                      placeholder="e.g. 6"
                      className="w-full rounded-[10px] border px-3 py-2 text-xs"
                      style={{ borderColor: "var(--color-mist)" }}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: "var(--color-graphite)" }}>
                      Target date (optional)
                    </label>
                    <input
                      type="date"
                      value={targetDate}
                      onChange={(e) => setTargetDate(e.target.value)}
                      className="w-full rounded-[10px] border px-3 py-2 text-xs"
                      style={{ borderColor: "var(--color-mist)" }}
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void regenerateDraft()}
                      className="rounded-[10px] border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                      style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
                    >
                      Recalculate fit
                    </button>
                  </div>
                </div>

                {(roadmap.fitNote || roadmap.changeNote) && (
                  <p className="text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                    {roadmap.changeNote || roadmap.fitNote}
                  </p>
                )}
                {prerequisiteWarning && (
                  <p
                    className="rounded-[10px] border px-3 py-2 text-xs"
                    style={{ backgroundColor: "var(--color-warning-50)", borderColor: "var(--color-warning-100)", color: "var(--color-warning)" }}
                  >
                    {prerequisiteWarning}
                  </p>
                )}
              </section>

              {/* Learning Map View */}
              {viewMode === "map" && (
                <section className="rounded-[12px] border bg-white p-6 space-y-5" style={{ borderColor: "var(--color-mist)" }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
                      Learning map · click any node to open advice & links
                    </h2>
                    <span className="text-xs" style={{ color: "var(--color-pewter)" }}>
                      {roadmap.phases.length} phases · {roadmap.tasks.length} nodes
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {roadmap.phases.map((phase, pIdx) => {
                      const phaseTasks = roadmap.tasks.filter((t) => t.phase === phase.title);
                      return (
                        <div
                          key={phase.title}
                          className="rounded-[12px] border p-4 space-y-3"
                          style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                        >
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--color-ember)" }}>
                              Phase {pIdx + 1} · {phase.estHours}h
                            </p>
                            <h3 className="text-xs font-semibold mt-0.5" style={{ color: "var(--color-ink)" }}>
                              {phase.title}
                            </h3>
                          </div>
                          <div className="space-y-2">
                            {phaseTasks.map((task) => {
                              const colors = nodeColors(task.status);
                              return (
                                <button
                                  key={task.id}
                                  type="button"
                                  onClick={() => setActiveTaskId(task.id)}
                                  className="w-full text-left rounded-[10px] border p-3 transition-shadow hover:shadow-sm cursor-pointer"
                                  style={{ backgroundColor: colors.bg, borderColor: colors.border }}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="text-[10px] font-semibold uppercase" style={{ color: colors.text }}>
                                      {task.isPrerequisite ? "Prerequisite" : "Target skill"}
                                    </span>
                                    <span className="text-[10px] tabular-nums" style={{ color: "var(--color-pewter)" }}>
                                      {task.estHours}h
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold mt-1" style={{ color: "var(--color-ink)" }}>
                                    {task.title}
                                  </p>
                                  <p className="text-[11px] mt-1" style={{ color: colors.text }}>
                                    {statusLabel(task.status)}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Roadmap List View */}
              {viewMode === "list" && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                      Click any task to open advice, marking controls, and checked learning links.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowCompleted((v) => !v)}
                      className="text-xs font-semibold underline underline-offset-2 cursor-pointer"
                      style={{ color: "var(--color-ember)" }}
                    >
                      {showCompleted ? "Collapse already-known tasks" : "Show already-known tasks"}
                    </button>
                  </div>

                  {roadmap.phases.map((phase) => {
                    const phaseTasks = roadmap.tasks.filter((t) => t.phase === phase.title);
                    return (
                      <section
                        key={phase.title}
                        className="rounded-[12px] border bg-white p-6 space-y-4"
                        style={{ borderColor: "var(--color-mist)" }}
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
                              {phase.title}
                            </h2>
                            <span className="text-xs font-medium tabular-nums" style={{ color: "var(--color-pewter)" }}>
                              {phase.estHours} hrs ({estimateLabel(roadmap.estimateSource)})
                            </span>
                          </div>
                          {phase.objective && (
                            <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                              <strong>Objective:</strong> {phase.objective}
                            </p>
                          )}
                          {phase.project && (
                            <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                              <strong>Portfolio project:</strong> {phase.project}
                            </p>
                          )}
                          {phase.milestone && (
                            <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                              <strong>Milestone:</strong> {phase.milestone}
                            </p>
                          )}
                        </div>

                        <div className="space-y-2.5">
                          {phaseTasks.map((task) => {
                            const collapsed = task.status === "completed_self_reported" && !showCompleted;
                            if (collapsed) {
                              return (
                                <div
                                  key={task.id}
                                  className="rounded-[10px] border px-4 py-2.5 flex items-center justify-between gap-3"
                                  style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                                >
                                  <span className="text-xs line-through" style={{ color: "var(--color-pewter)" }}>
                                    {task.title} · Already known (self-reported)
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => void updateTask(task, { marking: "need_study" })}
                                    className="text-xs font-semibold underline cursor-pointer"
                                    style={{ color: "var(--color-ember)" }}
                                  >
                                    Undo
                                  </button>
                                </div>
                              );
                            }

                            return (
                              <article
                                key={task.id}
                                className="rounded-[12px] border p-4 space-y-2.5 transition-colors hover:border-[var(--color-ember)]"
                                style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="space-y-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setActiveTaskId(task.id)}
                                        className="text-sm font-semibold text-left hover:underline cursor-pointer"
                                        style={{ color: "var(--color-ink)" }}
                                      >
                                        {task.title}
                                      </button>
                                      <StatusBadge tone={statusTone(task.status)}>
                                        {statusLabel(task.status)}
                                      </StatusBadge>
                                    </div>
                                    <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                                      {task.topic}
                                    </p>
                                    {task.advice && (
                                      <p className="text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                                        {task.advice}
                                      </p>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setActiveTaskId(task.id)}
                                    className="shrink-0 rounded-[10px] border bg-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                                    style={{ borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
                                  >
                                    Open ({task.estHours}h)
                                  </button>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {/* Node / Task Detail Modal */}
      {activeTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="roadmap-node-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveTaskId(null);
          }}
        >
          <div
            ref={modalRef}
            tabIndex={-1}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[16px] border bg-white p-6 space-y-5 shadow-xl focus:outline-none"
            style={{ borderColor: "var(--color-mist)" }}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--color-ember)" }}>
                  {activeTask.phase} · {activeTask.isPrerequisite ? "Prerequisite topic" : "Target skill"}
                </p>
                <h2 id="roadmap-node-modal-title" className="text-xl font-semibold mt-1" style={{ color: "var(--color-ink)" }}>
                  {activeTask.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveTaskId(null)}
                className="rounded-[8px] border px-2.5 py-1 text-xs font-semibold cursor-pointer"
                style={{ borderColor: "var(--color-mist)", color: "var(--color-graphite)" }}
              >
                Esc · Close
              </button>
            </div>

            <div className="rounded-[12px] border p-4 space-y-2" style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}>
              <p className="text-xs font-semibold" style={{ color: "var(--color-ink)" }}>
                Why it matters · {roadmap?.currentLevel} → {roadmap?.targetLevel} · {roadmap?.priority} priority
              </p>
              {roadmap?.demandCitation && (
                <p className="text-xs" style={{ color: "var(--color-graphite)" }}>{roadmap.demandCitation}</p>
              )}
              {roadmap?.coverage && (
                <p className="text-xs" style={{ color: "var(--color-graphite)" }}>Curriculum status: {roadmap.coverage}</p>
              )}
              <p className="text-xs leading-relaxed pt-1" style={{ color: "var(--color-ink)" }}>
                {activeTask.advice}
              </p>
              {activeTask.milestone && (
                <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                  <strong>Milestone:</strong> {activeTask.milestone}
                </p>
              )}
              <p className="text-[11px]" style={{ color: "var(--color-pewter)" }}>
                {activeTask.estHours} hours ({estimateLabel(activeTask.estimateSource)})
              </p>
            </div>

            {/* Marking Controls */}
            <div className="space-y-3">
              <p className="text-xs font-semibold" style={{ color: "var(--color-ink)" }}>
                Mark your progress {roadmap?.saved ? "" : "(save roadmap first to persist)"}
              </p>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: "already_know", label: "I already know this", activeStatus: "completed_self_reported" },
                    { id: "not_sure", label: "Not sure", activeStatus: "in_progress" },
                    { id: "need_study", label: "I need to study this", activeStatus: "not_started" },
                  ] as const
                ).map((opt) => {
                  const active = activeTask.status === opt.activeStatus;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={modalBusy}
                      onClick={() => void updateTask(activeTask, { marking: opt.id })}
                      className="rounded-[10px] border px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      style={{
                        backgroundColor: active ? "var(--color-carbon)" : "var(--color-paper)",
                        borderColor: active ? "var(--color-carbon)" : "var(--color-mist)",
                        color: active ? "var(--color-paper)" : "var(--color-ink)",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: "var(--color-graphite)" }}>
                    Add project link (turns into evidence-linked progress)
                  </label>
                  <input
                    type="url"
                    value={modalLink}
                    onChange={(e) => setModalLink(e.target.value)}
                    placeholder="https://github.com/..."
                    className="w-full rounded-[10px] border px-3 py-2 text-xs"
                    style={{ borderColor: "var(--color-mist)" }}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: "var(--color-graphite)" }}>
                    One-line note
                  </label>
                  <input
                    type="text"
                    value={modalNote}
                    onChange={(e) => setModalNote(e.target.value)}
                    placeholder="What you built or want to revisit"
                    className="w-full rounded-[10px] border px-3 py-2 text-xs"
                    style={{ borderColor: "var(--color-mist)" }}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={modalBusy}
                  onClick={() =>
                    void updateTask(activeTask, {
                      note: modalNote,
                      evidenceLink: modalLink.trim() || null,
                    })
                  }
                  className="rounded-[10px] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: "var(--color-ember)" }}
                >
                  Save note & project link
                </button>
                {liveMode && onReassess && activeTask.status === "completed_evidence_linked" && (
                  <button
                    type="button"
                    disabled={reassessBusy}
                    onClick={onReassess}
                    className="rounded-[10px] border px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                    style={{ borderColor: "var(--color-ember)", color: "var(--color-ember)" }}
                  >
                    {reassessBusy ? "Reassessing…" : "Reassess with new evidence"}
                  </button>
                )}
              </div>
            </div>

            {/* Checked Learning Links */}
            <div className="space-y-3 border-t pt-4" style={{ borderColor: "var(--color-mist)" }}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--color-ink)" }}>
                  Checked learning links (up to 5)
                </h3>
                {liveMode && roadmap?.saved && (
                  <button
                    type="button"
                    disabled={modalBusy || Boolean(activeTask.findMoreUsed)}
                    onClick={() => void findMore(activeTask)}
                    className="text-xs font-semibold underline cursor-pointer disabled:opacity-45"
                    style={{ color: "var(--color-ember)" }}
                  >
                    {activeTask.findMoreUsed ? "Find more used" : "Find more"}
                  </button>
                )}
              </div>

              {activeTask.links.length > 0 ? (
                <div className="space-y-2">
                  {activeTask.links.slice(0, 5).map((link, idx) => (
                    <div
                      key={link.id || `${link.url}-${idx}`}
                      className="rounded-[10px] border p-3 flex flex-wrap items-center justify-between gap-2"
                      style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate" style={{ color: "var(--color-ink)" }}>
                          {link.title}
                        </p>
                        <p className="text-[11px]" style={{ color: "var(--color-graphite)" }}>
                          {[
                            link.provider,
                            link.source,
                            link.level,
                            link.cost,
                            link.duration,
                            link.lastChecked ? `Checked ${link.lastChecked}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noreferrer"
                        className="shrink-0 rounded-[8px] border bg-white px-3 py-1 text-xs font-semibold"
                        style={{ borderColor: "var(--color-mist)", color: "var(--color-ember)" }}
                      >
                        Open ↗
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-[10px] border p-3 text-xs" style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)", color: "var(--color-graphite)" }}>
                  No verified resource found.
                  {activeTask.suggestedSearch ? ` Suggested search: “${activeTask.suggestedSearch}”` : ""}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
