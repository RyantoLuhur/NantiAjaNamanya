import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type ApiError } from "../api/client";
import { StatusBadge } from "../components/StatusBadge";
import { WorkspaceStepper } from "../components/WorkspaceStepper";
import type {
  RoadmapLink,
  RoadmapStepItem,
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

const DONE_STATUSES = new Set(["completed_evidence_linked", "completed_self_reported"]);

function estimateLabel(source?: string): string {
  return source === "template_estimate" ? "template estimate" : "LLM estimate";
}

function statusLabel(status: string): string {
  if (status === "completed_evidence_linked") return "Completed (evidence linked)";
  if (status === "completed_self_reported") return "Already known (self-reported)";
  if (status === "in_progress") return "Not sure / in progress";
  return "Needs study";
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

function tagColor(tag: string): string {
  switch (String(tag).toLowerCase()) {
    case "learn":
      return "var(--color-carbon)";
    case "build":
      return "var(--color-ember)";
    case "prove":
      return "var(--color-positive)";
    default:
      return "var(--color-graphite)";
  }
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
  const rawSteps = (raw.steps as Record<string, unknown>[] | undefined) ?? [];
  const steps: RoadmapStepItem[] = rawSteps.map((step, idx) => {
    const links = ((step.links as Record<string, unknown>[] | undefined) ?? []).map((l, lIdx) =>
      mapLink(l, `draft-${idx}-${lIdx}`),
    );
    return {
      id: `draft-${idx}`,
      gapId: String(step.gapId ?? raw.gapId ?? ""),
      prerequisiteGapId: String(step.prerequisiteGapId ?? ""),
      orderIndex: idx,
      phase: String(step.title ?? `Step ${idx + 1}`),
      tag: String(step.tag ?? "Learn"),
      title: String(step.title ?? `Step ${idx + 1}`),
      topic: String(step.topic ?? step.title ?? ""),
      exercise: String(step.exercise ?? ""),
      milestone: String(step.milestone ?? ""),
      taskType: idx === 0 ? "prerequisite" : "target_skill",
      isPrerequisite: idx === 0,
      status: "not_started",
      currentLevel: String(raw.currentLevel ?? "None"),
      targetLevel: String(raw.targetLevel ?? "Beginner"),
      priority: String(raw.priority ?? "Medium"),
      curriculumStatus: raw.coverage ? String(raw.coverage) : null,
      objective: String(step.tag ?? ""),
      advice: String(step.advice ?? step.exercise ?? ""),
      estDuration: String(step.estDuration ?? `${Number(step.estHours ?? 0)} hours`),
      estHours: Number(step.estHours ?? 0),
      estimateSource: String(step.estimateSource ?? raw.estimateSource ?? "template_estimate"),
      evidenceLink: null,
      note: "",
      findMoreUsed: false,
      resourceNote: String(step.resourceNote ?? ""),
      suggestedSearch: String(step.suggestedSearch ?? ""),
      isCapstone: Boolean(step.isCapstone),
      links,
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
    totalHours: Number(raw.totalHours ?? steps.reduce((s, t) => s + t.estHours, 0)),
    estimateSource: String(raw.estimateSource ?? "template_estimate"),
    source: String(raw.source ?? "template"),
    confidence: String(raw.confidence ?? "Medium"),
    warnings: Array.isArray(raw.warnings) ? raw.warnings.map(String) : [],
    steps,
    rawDraft: raw,
  };
}

function mapSavedToState(raw: Record<string, unknown>): SkillRoadmapState {
  const rawSteps = (raw.steps as Record<string, unknown>[] | undefined) ?? [];
  const steps: RoadmapStepItem[] = rawSteps.map((step, idx) => ({
    id: String(step.id ?? `step-${idx}`),
    gapId: step.gapId ? String(step.gapId) : null,
    prerequisiteGapId: step.prerequisiteGapId ? String(step.prerequisiteGapId) : null,
    orderIndex: Number(step.orderIndex ?? idx),
    phase: String(step.phase ?? step.title ?? "Roadmap"),
    tag: String(step.tag ?? "Learn"),
    title: String(step.title ?? ""),
    topic: String(step.topic ?? ""),
    exercise: String(step.exercise ?? ""),
    milestone: String(step.milestone ?? ""),
    taskType: String(step.taskType ?? "target_skill"),
    isPrerequisite: Boolean(step.isPrerequisite),
    status: String(step.status ?? "not_started"),
    currentLevel: step.currentLevel ? String(step.currentLevel) : null,
    targetLevel: step.targetLevel ? String(step.targetLevel) : null,
    priority: step.priority ? String(step.priority) : null,
    curriculumStatus: step.curriculumStatus ? String(step.curriculumStatus) : null,
    objective: String(step.objective ?? step.tag ?? ""),
    advice: String(step.advice ?? ""),
    estDuration: step.estDuration ? String(step.estDuration) : null,
    estHours: Number(step.estHours ?? 0),
    estimateSource: String(step.estimateSource ?? raw.estimateSource ?? "llm_estimate"),
    evidenceLink: step.evidenceLink ? String(step.evidenceLink) : null,
    note: String(step.note ?? ""),
    findMoreUsed: Boolean(step.findMoreUsed),
    resourceNote: String(step.resourceNote ?? ""),
    suggestedSearch: String(step.suggestedSearch ?? ""),
    isCapstone: Boolean(step.isCapstone),
    links: ((step.links as Record<string, unknown>[] | undefined) ?? []).map((l, lIdx) =>
      mapLink(l, `${idx}-${lIdx}`),
    ),
  }));

  const firstStep = steps[0];
  return {
    id: String(raw.id ?? ""),
    saved: true,
    version: Number(raw.version ?? 1),
    jobId: String(raw.jobId ?? ""),
    jobTitle: String(raw.jobTitle ?? ""),
    company: String(raw.company ?? ""),
    skillName: String(raw.skillName ?? ""),
    currentLevel: firstStep?.currentLevel ?? "None",
    targetLevel: firstStep?.targetLevel ?? "Beginner",
    priority: firstStep?.priority ?? "Medium",
    demandCitation: "",
    coverage: firstStep?.curriculumStatus ?? null,
    summary: String(raw.summary ?? ""),
    changeNote: String(raw.changeNote ?? ""),
    totalHours: Number(raw.totalHours ?? 0),
    hoursPerWeek: raw.hoursPerWeek != null ? Number(raw.hoursPerWeek) : null,
    targetDate: raw.targetDate ? String(raw.targetDate) : null,
    estimateSource: String(raw.estimateSource ?? "llm_estimate"),
    source: raw.model ? "llm" : "template",
    steps,
    rawDraft: raw,
  };
}

function buildDemoDraft(jobId: string, skillName: string, jobTitle?: string, company?: string): SkillRoadmapState {
  const baseLinks: RoadmapLink[] = [
    {
      id: "demo-link-1",
      title: `${skillName} official tutorial`,
      url: "https://docs.python.org/3/",
      provider: "Official docs",
      level: "Beginner",
      cost: "Free",
      kind: "documentation",
      source: "Tavily",
      checked: true,
    },
    {
      id: "demo-link-2",
      title: `${skillName} practice exercises`,
      url: "https://example.com/practice",
      provider: "Example",
      level: "Beginner",
      cost: "Free",
      kind: "practice",
      source: "Tavily",
      checked: true,
    },
  ];

  const steps: RoadmapStepItem[] = [
    {
      id: "demo-task-1",
      phase: `${skillName} fundamentals`,
      tag: "Learn",
      title: `${skillName} fundamentals`,
      topic: `Core concepts, terminology, and local setup for ${skillName}`,
      exercise: `Set up a clean workspace and run 3 starter examples.`,
      milestone: `You can explain the core ${skillName} ideas in your own words.`,
      taskType: "prerequisite",
      isPrerequisite: true,
      status: "not_started",
      currentLevel: "None",
      targetLevel: "Intermediate",
      priority: "High",
      objective: "Learn",
      advice: `Start with fundamentals before jumping to frameworks. This topic underpins the rest of your ${skillName} roadmap.`,
      estHours: 4,
      estimateSource: "template_estimate",
      isCapstone: false,
      links: baseLinks.slice(0, 2),
    },
    {
      id: "demo-task-2",
      phase: `Applied ${skillName}`,
      tag: "Build",
      title: `Applied ${skillName}`,
      topic: `Common patterns and debugging workflows in ${skillName}`,
      exercise: `Build a small feature using ${skillName} and write 2 sanity checks.`,
      milestone: `A working ${skillName} deliverable you can explain out loud.`,
      taskType: "target_skill",
      isPrerequisite: false,
      status: "not_started",
      currentLevel: "None",
      targetLevel: "Intermediate",
      priority: "High",
      objective: "Build",
      advice: `Focus on practical patterns employers ask for in ${jobTitle || "entry-level"} postings.`,
      estHours: 6,
      estimateSource: "template_estimate",
      isCapstone: false,
      links: baseLinks.slice(0, 2),
    },
    {
      id: "demo-task-3",
      phase: `Publish ${skillName} proof`,
      tag: "Prove",
      title: `Publish ${skillName} proof`,
      topic: `Package your work with a clear README and measurable result`,
      exercise: `Push your project to GitHub and paste the link below.`,
      milestone: `Public repo with README linked as evidence for ${skillName}.`,
      taskType: "target_skill",
      isPrerequisite: false,
      status: "not_started",
      currentLevel: "None",
      targetLevel: "Intermediate",
      priority: "High",
      objective: "Prove",
      advice: `Linking a real project turns self-reported progress into evidence-linked progress for Reassess.`,
      estHours: 5,
      estimateSource: "template_estimate",
      isCapstone: true,
      links: baseLinks.slice(0, 1),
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
    summary: `Sequential learning plan for ${skillName} (demo preview).`,
    fitNote: "Demo mode: hour figures are template estimates, not measured time.",
    totalHours: 15,
    estimateSource: "template_estimate",
    source: "template",
    steps,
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
    () => roadmap?.steps.find((t) => t.id === activeTaskId) ?? null,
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
      const saved = await api<Record<string, unknown> | null>(
        `/jobs/${encodeURIComponent(jobId)}/roadmap?skill=${encodeURIComponent(skillName)}`,
      );
      if (saved) {
        const mapped = mapSavedToState(saved);
        setRoadmap(mapped);
        setSavedBackup(mapped);
        if (mapped.hoursPerWeek) setHoursPerWeek(String(mapped.hoursPerWeek));
        if (mapped.targetDate) setTargetDate(mapped.targetDate);
      } else {
        const draft = await api<Record<string, unknown>>(
          `/jobs/${encodeURIComponent(jobId)}/roadmap`,
          { method: "POST", body: JSON.stringify({ skillName }) },
        );
        setRoadmap(mapDraftToState(draft));
        setSavedBackup(null);
      }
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
      const saved = await api<Record<string, unknown> | null>(
        `/jobs/${encodeURIComponent(jobId)}/roadmap?skill=${encodeURIComponent(skillName)}`,
      );
      if (!saved) throw new Error("The saved roadmap could not be reloaded.");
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
    task: RoadmapStepItem,
    payload: { marking?: string; note?: string; evidenceLink?: string | null },
  ) => {
    if (!roadmap) return;
    if (!liveMode || !roadmap.saved) {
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
        const steps = prev.steps.map((t) =>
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
        const totalHours = steps
          .filter((t) => !DONE_STATUSES.has(t.status))
          .reduce((sum, t) => sum + t.estHours, 0);
        return { ...prev, steps, totalHours };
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
      const updatedTask: RoadmapStepItem = {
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
              steps: prev.steps.map((t) => (t.id === task.id ? updatedTask : t)),
            }
          : prev,
      );
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setModalBusy(false);
    }
  };

  const findMore = async (task: RoadmapStepItem) => {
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
              steps: prev.steps.map((t) =>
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

  const prerequisiteWarning = useMemo(() => {
    if (!roadmap) return "";
    const firstDone = roadmap.steps.find(
      (t) => t.status === "completed_self_reported",
    );
    const needsStudyAfter = roadmap.steps.find(
      (t, idx) =>
        firstDone && roadmap.steps.indexOf(firstDone) < idx && t.status === "not_started",
    );
    if (firstDone && needsStudyAfter) {
      return `Coach note: You marked “${firstDone.title}” as already known, while “${needsStudyAfter.title}” still needs study.`;
    }
    return "";
  }, [roadmap]);

  const hasEvidenceLinked = useMemo(
    () => Boolean(roadmap?.steps.some((t) => t.status === "completed_evidence_linked")),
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
                      {roadmap.steps.length} steps
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
                    {roadmap.steps.map((step) => {
                      const colors = nodeColors(step.status);
                      return (
                        <button
                          key={step.id}
                          type="button"
                          onClick={() => setActiveTaskId(step.id)}
                          className="w-full text-left rounded-[10px] border p-3 transition-shadow hover:shadow-sm cursor-pointer"
                          style={{ backgroundColor: colors.bg, borderColor: colors.border }}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-semibold uppercase" style={{ color: tagColor(step.tag) }}>
                              {step.tag}
                            </span>
                            <span className="text-[10px] tabular-nums" style={{ color: "var(--color-pewter)" }}>
                              {step.estHours}h
                            </span>
                          </div>
                          <p className="text-xs font-semibold mt-1" style={{ color: "var(--color-ink)" }}>
                            {step.title}
                          </p>
                          <p className="text-[11px] mt-1" style={{ color: colors.text }}>
                            {statusLabel(step.status)}
                          </p>
                          {step.isCapstone && (
                            <p className="text-[10px] mt-1" style={{ color: "var(--color-positive)", fontWeight: 600 }}>
                              Capstone · publish proof
                            </p>
                          )}
                        </button>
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
                      {showCompleted ? "Collapse already-known steps" : "Show already-known steps"}
                    </button>
                  </div>

                  {roadmap.steps.map((step) => {
                    const collapsed = step.status === "completed_self_reported" && !showCompleted;
                    if (collapsed) {
                      return (
                        <div
                          key={step.id}
                          className="rounded-[10px] border px-4 py-2.5 flex items-center justify-between gap-3"
                          style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                        >
                          <span className="text-xs line-through" style={{ color: "var(--color-pewter)" }}>
                            {step.title} · Already known (self-reported)
                          </span>
                          <button
                            type="button"
                            onClick={() => void updateTask(step, { marking: "need_study" })}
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
                        key={step.id}
                        className="rounded-[12px] border p-4 space-y-2.5 transition-colors hover:border-[var(--color-ember)]"
                        style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)" }}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded border"
                              style={{
                                borderColor: tagColor(step.tag),
                                color: tagColor(step.tag),
                              }}
                            >
                              {step.tag}
                            </span>
                            {step.isCapstone && (
                              <span
                                className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded border"
                                style={{
                                  borderColor: "var(--color-positive)",
                                  color: "var(--color-positive)",
                                }}
                              >
                                Capstone
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTaskId(step.id)}
                            className="shrink-0 rounded-[10px] border bg-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                            style={{ borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
                          >
                            Open ({step.estHours}h)
                          </button>
                        </div>
                        <h3 className="text-sm font-semibold" style={{ color: "var(--color-ink)" }}>{step.title}</h3>
                        <p className="text-xs" style={{ color: "var(--color-graphite)" }}>{step.topic}</p>
                        {step.advice && (
                          <p className="text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                            {step.advice}
                          </p>
                        )}
                        <p className="text-xs font-medium" style={{ color: "var(--color-pewter)" }}>
                          <strong>Milestone:</strong> {step.milestone}
                        </p>
                        <p className="text-xs font-medium" style={{ color: "var(--color-pewter)" }}>
                          {step.estHours} hours ({estimateLabel(step.estimateSource)})
                        </p>

                        {!!(step.links ?? []).length && (
                          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                            {(step.links ?? []).map((link, idx) => (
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
                        )}
                        {!(step.links ?? []).length && (
                          <div className="rounded-[10px] border p-3 text-xs" style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)", color: "var(--color-graphite)" }}>
                            No verified resource found.
                            {step.suggestedSearch ? ` Suggested search: “${step.suggestedSearch}”` : ""}
                          </div>
                        )}
                      </article>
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
