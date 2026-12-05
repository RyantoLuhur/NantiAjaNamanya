import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type ApiError } from "../api/client";
import { DuolingoSkillTree } from "../components/DuolingoSkillTree";
import { StatusBadge } from "../components/StatusBadge";
import { WorkspaceStepper } from "../components/WorkspaceStepper";
import {
  INITIAL_RANKED_JOBS,
  type JobPostingItem,
  type RoadmapLink,
  type RoadmapStepItem,
  type SkillRoadmapState,
} from "../types/assessment";

interface RoadmapPageProps {
  jobId: string;
  skillName: string;
  liveMode: boolean;
  libraryRoadmapId?: string;
  jobTitleHint?: string;
  companyHint?: string;
  jobs?: JobPostingItem[];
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
  const draftSteps = (raw.steps as Record<string, unknown>[] | undefined) ?? [];
  const tasks = (raw.tasks as Record<string, unknown>[] | undefined) ?? [];
  const steps: RoadmapStepItem[] = tasks.map((task, idx) => {
    const draft = draftSteps[idx];
    const step: Record<string, unknown> = { ...draft, ...task, exercise: task.exercise || draft?.exercise };
    return {
      id: String(task.id),
      gapId: step.gapId ? String(step.gapId) : null,
      prerequisiteGapId: step.prerequisiteGapId ? String(step.prerequisiteGapId) : null,
      orderIndex: Number(step.orderIndex ?? idx),
      phase: String(step.phase ?? step.title ?? "Roadmap"),
      tag: String(step.tag || step.objective || "Learn"),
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
    };
  });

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
  // Offline samples must not claim that fabricated or unrelated URLs were checked.
  const baseLinks: RoadmapLink[] = [];

  const steps: RoadmapStepItem[] = [
    {
      id: `${jobId}-${skillName}-step-1`,
      phase: `${skillName} fundamentals`,
      tag: "Learn",
      title: `${skillName} core foundations`,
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
      advice: `Start with fundamentals before jumping to frameworks. This underpins the rest of your ${skillName} path for ${company || "your target role"}.`,
      estHours: 4,
      estimateSource: "template_estimate",
      isCapstone: false,
      links: baseLinks.slice(0, 2),
    },
    {
      id: `${jobId}-${skillName}-step-2`,
      phase: `Applied patterns`,
      tag: "Learn",
      title: `${skillName} workflows & patterns`,
      topic: `Production patterns, configuration, and debugging in ${skillName}`,
      exercise: `Trace common failure modes and document 3 key design choices.`,
      milestone: `You can diagnose and fix typical ${skillName} issues independently.`,
      taskType: "target_skill",
      isPrerequisite: false,
      status: "not_started",
      currentLevel: "None",
      targetLevel: "Intermediate",
      priority: "High",
      objective: "Learn",
      advice: `Focus on the workflows hiring teams test in ${jobTitle || "entry-level"} technical interviews.`,
      estHours: 4,
      estimateSource: "template_estimate",
      isCapstone: false,
      links: baseLinks.slice(0, 2),
    },
    {
      id: `${jobId}-${skillName}-step-3`,
      phase: `Applied ${skillName}`,
      tag: "Build",
      title: `Build a ${skillName} mini-project`,
      topic: `Hands-on feature build with sanity checks and clean structure`,
      exercise: `Build a small feature using ${skillName} and write 2 sanity checks.`,
      milestone: `A working ${skillName} deliverable you can explain out loud.`,
      taskType: "target_skill",
      isPrerequisite: false,
      status: "not_started",
      currentLevel: "None",
      targetLevel: "Intermediate",
      priority: "High",
      objective: "Build",
      advice: `Practical code beats passive tutorials. Keep scope small enough to finish in one weekend.`,
      estHours: 6,
      estimateSource: "template_estimate",
      isCapstone: false,
      links: baseLinks.slice(0, 2),
    },
    {
      id: `${jobId}-${skillName}-step-4`,
      phase: `Publish ${skillName} proof`,
      tag: "Prove",
      title: `Publish ${skillName} capstone proof`,
      topic: `Package your work with a clear README and measurable result`,
      exercise: `Push your project to GitHub and attach the link as proof.`,
      milestone: `Public repo with README linked as evidence for ${skillName}.`,
      taskType: "target_skill",
      isPrerequisite: false,
      status: "not_started",
      currentLevel: "None",
      targetLevel: "Intermediate",
      priority: "High",
      objective: "Prove",
      advice: `Linking a real project turns self-reported progress into evidence-linked readiness for ${company || "this role"}.`,
      estHours: 5,
      estimateSource: "template_estimate",
      isCapstone: true,
      links: baseLinks.slice(0, 1),
    },
  ];

  return {
    id: `demo-${jobId}-${skillName}`,
    saved: false,
    jobId,
    jobTitle: jobTitle || "Target Role",
    company: company || "Demo Company",
    skillName,
    currentLevel: "None",
    targetLevel: "Intermediate",
    priority: "High",
    demandCitation: "Demo sample estimate",
    summary: `Interactive skill tree for ${skillName} targeting ${company || "your selected role"}.`,
    fitNote: "Demo mode: hour figures are template estimates, not measured time.",
    totalHours: 19,
    estimateSource: "template_estimate",
    source: "template",
    steps,
  };
}

export function RoadmapPage({
  jobId,
  skillName,
  liveMode,
  libraryRoadmapId,
  jobTitleHint,
  companyHint,
  jobs,
  onNavigateStep,
  onBackToGaps,
  onBackHome,
  onReassess,
  reassessBusy = false,
}: RoadmapPageProps) {
  const companyJobs = useMemo(
    () => (jobs && jobs.length > 0 ? jobs : INITIAL_RANKED_JOBS),
    [jobs],
  );
  const [activeJobId, setActiveJobId] = useState<string>(() => {
    if (jobId && companyJobs.some((j) => j.id === jobId)) return jobId;
    return companyJobs[0]?.id ?? "";
  });

  const activeCompanyJob = useMemo(
    () => companyJobs.find((j) => j.id === activeJobId) ?? companyJobs[0] ?? null,
    [companyJobs, activeJobId],
  );

  const skillCategoriesForJob = useMemo(() => {
    if (!activeCompanyJob) return [];
    const missing = activeCompanyJob.missingSkills.map((name) => ({ name, kind: "Missing" as const }));
    const unconfirmed = activeCompanyJob.unconfirmedSkills.map((name) => ({ name, kind: "Needs proof" as const }));
    const combined = [...missing, ...unconfirmed];
    if (skillName && activeCompanyJob.id === jobId && !combined.some((c) => c.name === skillName)) {
      combined.unshift({ name: skillName, kind: "Missing" as const });
    }
    return combined.length > 0 ? combined : [{ name: skillName || "Core Skill", kind: "Missing" as const }];
  }, [activeCompanyJob, jobId, skillName]);

  const [activeSkillName, setActiveSkillName] = useState<string>(() => {
    if (skillName) return skillName;
    const firstJob = companyJobs.find((j) => j.id === jobId) ?? companyJobs[0];
    return firstJob?.missingSkills[0] ?? firstJob?.unconfirmedSkills[0] ?? "FastAPI";
  });

  useEffect(() => {
    if (jobId && companyJobs.some((j) => j.id === jobId)) {
      setActiveJobId(jobId);
    }
  }, [jobId, companyJobs]);

  useEffect(() => {
    if (skillName) {
      setActiveSkillName(skillName);
    }
  }, [skillName]);

  const [demoRoadmaps, setDemoRoadmaps] = useState<Record<string, SkillRoadmapState>>({});
  const demoRoadmapsRef = useRef(demoRoadmaps);
  demoRoadmapsRef.current = demoRoadmaps;

  const activeKey = `${activeJobId}::${activeSkillName}`;
  const effectiveJobTitle = activeCompanyJob?.title || jobTitleHint || "Selected role";
  const effectiveCompany = activeCompanyJob?.company || companyHint || "Target company";

  const [roadmap, setRoadmap] = useState<SkillRoadmapState | null>(null);
  const [savedBackup, setSavedBackup] = useState<SkillRoadmapState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [viewMode, setViewMode] = useState<"list" | "map">("map");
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
    if (!activeJobId || !activeSkillName) {
      setError("Select a skill gap first to open its roadmap.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    setConfirmReplace(false);

    if (!liveMode) {
      const cached = demoRoadmapsRef.current[activeKey];
      const next = cached ?? buildDemoDraft(activeJobId, activeSkillName, effectiveJobTitle, effectiveCompany);
      setRoadmap(next);
      setLoading(false);
      return;
    }

    try {
      const saved = await api<Record<string, unknown> | null>(
        libraryRoadmapId && activeJobId === jobId && activeSkillName === skillName
          ? `/roadmaps/${libraryRoadmapId}`
          : `/jobs/${encodeURIComponent(activeJobId)}/roadmap?skill=${encodeURIComponent(activeSkillName)}`,
      );
      if (saved) {
        const mapped = mapSavedToState(saved);
        setRoadmap(mapped);
        setSavedBackup(mapped);
        if (mapped.hoursPerWeek) setHoursPerWeek(String(mapped.hoursPerWeek));
        if (mapped.targetDate) setTargetDate(mapped.targetDate);
      } else {
        const draft = await api<Record<string, unknown>>(
          `/jobs/${encodeURIComponent(activeJobId)}/roadmap`,
          { method: "POST", body: JSON.stringify({ skillName: activeSkillName }) },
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
          `/jobs/${encodeURIComponent(activeJobId)}/roadmap`,
          {
            method: "POST",
            body: JSON.stringify({ skillName: activeSkillName }),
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
  }, [activeJobId, activeSkillName, activeKey, liveMode, effectiveJobTitle, effectiveCompany, libraryRoadmapId, jobId, skillName]);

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
      const fresh = buildDemoDraft(activeJobId, activeSkillName, effectiveJobTitle, effectiveCompany);
      setRoadmap(fresh);
      setDemoRoadmaps((cache) => ({ ...cache, [activeKey]: fresh }));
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
        `/jobs/${encodeURIComponent(activeJobId)}/roadmap`,
        {
          method: "POST",
          body: JSON.stringify({
            skillName: activeSkillName,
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
      const savedDemo = { ...roadmap, saved: true, id: `demo-saved-${activeKey}` };
      setRoadmap(savedDemo);
      setDemoRoadmaps((cache) => ({ ...cache, [activeKey]: savedDemo }));
      setNotice("Marked saved for this demo only; not stored in your profile.");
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
      await api(`/jobs/${encodeURIComponent(activeJobId)}/roadmap/save`, {
        method: "POST",
        body: JSON.stringify({
          skillName: roadmap.skillName || activeSkillName,
          draft: roadmap.rawDraft,
          replace,
          hoursPerWeek: parsedHours && parsedHours > 0 ? parsedHours : undefined,
          targetDate: targetDate.trim() || undefined,
        }),
      });
      const saved = await api<Record<string, unknown> | null>(
        `/jobs/${encodeURIComponent(activeJobId)}/roadmap?skill=${encodeURIComponent(activeSkillName)}`,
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
        const updated = { ...prev, steps, totalHours };
        setDemoRoadmaps((cache) => ({ ...cache, [activeKey]: updated }));
        return updated;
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
    <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-warm-fog)" }}>
      {!libraryRoadmapId && <WorkspaceStepper currentStep={5} onNavigateStep={onNavigateStep} onBackHome={onBackHome} />}

      <main className="flex-1 pt-10 pb-14 sm:pt-14 sm:pb-20">
        <div className="max-w-[1120px] mx-auto px-5 sm:px-8 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                Step 05 · Personalized Skill Trees
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight" style={{ color: "var(--color-ink)" }}>
                {roadmap?.skillName || activeSkillName}
              </h1>
              <p className="text-sm" style={{ color: "var(--color-graphite)" }}>
                Chasing <strong style={{ color: "var(--color-ink)" }}>{effectiveJobTitle}</strong>
                {effectiveCompany ? ` · ${effectiveCompany}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onBackToGaps}
                className="rounded-[12px] border px-4 py-2 text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
              >
                {libraryRoadmapId ? "Back to my workspace" : "← Back to Gaps"}
              </button>
              {liveMode && onReassess && (
                <button
                  type="button"
                  disabled={reassessBusy}
                  onClick={onReassess}
                  className="rounded-[12px] border px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: hasEvidenceLinked ? "var(--color-action)" : "var(--color-paper)",
                    borderColor: hasEvidenceLinked ? "var(--color-ember)" : "var(--color-mist)",
                    color: hasEvidenceLinked ? "var(--color-on-action)" : "var(--color-ink)",
                  }}
                >
                  {reassessBusy ? "Reassessing…" : "Reassess"}
                </button>
              )}
            </div>
          </div>

          {/* Multi-Company Switcher & Per-Company Skill Categories */}
          <section
            className="rounded-[16px] border p-4 sm:p-5 space-y-4"
            style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                  1. Target Companies ({companyJobs.length})
                </p>
                <span className="text-[11px]" style={{ color: "var(--color-pewter)" }}>
                  Switch companies to view each role’s skill categories
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {companyJobs.map((cJob) => {
                  const isCurrentCo = cJob.id === activeJobId;
                  const totalCoSkills = cJob.missingSkills.length + cJob.unconfirmedSkills.length;
                  const initials = cJob.company
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((w) => w[0]?.toUpperCase() ?? "")
                    .join("");
                  const masteredCount = [...cJob.missingSkills, ...cJob.unconfirmedSkills].filter((sk) => {
                    const cached = demoRoadmaps[`${cJob.id}::${sk}`];
                    return cached && cached.steps.every((st) => DONE_STATUSES.has(st.status));
                  }).length;

                  return (
                    <button
                      key={cJob.id}
                      type="button"
                      onClick={() => {
                        setActiveJobId(cJob.id);
                        const firstGap = cJob.missingSkills[0] ?? cJob.unconfirmedSkills[0] ?? "Core Skill";
                        setActiveSkillName(firstGap);
                      }}
                      aria-pressed={isCurrentCo}
                      className="flex items-center gap-3 rounded-[12px] border p-3 text-left transition-all cursor-pointer"
                      style={{
                        backgroundColor: isCurrentCo ? "#EEF2FF" : "#FFFFFF",
                        borderColor: isCurrentCo ? "#3730A3" : "#E2E8F0",
                        boxShadow: isCurrentCo ? "0 6px 16px -8px rgba(55, 48, 163, 0.32)" : "none",
                      }}
                    >
                      <div
                        className="w-9 h-9 rounded-[10px] border flex items-center justify-center text-xs font-semibold shrink-0"
                        style={{
                          backgroundColor: cJob.companyProfile?.accentBg ?? "#EEF2FF",
                          color: cJob.companyProfile?.accentText ?? "#3730A3",
                          borderColor: "var(--color-mist)",
                        }}
                      >
                        {initials || "CO"}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold truncate" style={{ color: "var(--color-ink)" }}>
                          {cJob.company}
                        </p>
                        <p className="text-[11px] truncate" style={{ color: "var(--color-graphite)" }}>
                          {cJob.title}
                        </p>
                        <p className="text-[10px] font-medium mt-0.5 tabular-nums" style={{ color: masteredCount > 0 ? "#059669" : "#64748B" }}>
                          {masteredCount}/{totalCoSkills} skill trees done
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t space-y-2" style={{ borderColor: "var(--color-mist)" }}>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                  2. Skill Categories for {effectiveCompany}
                </p>
                <span className="text-[11px]" style={{ color: "var(--color-pewter)" }}>
                  Pick a skill category to open its tree
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {skillCategoriesForJob.map((cat) => {
                  const isCurrentSkill = cat.name === activeSkillName;
                  const cached = demoRoadmaps[`${activeJobId}::${cat.name}`];
                  const doneNodes = cached
                    ? cached.steps.filter((s) => DONE_STATUSES.has(s.status)).length
                    : 0;
                  const totalNodes = cached ? cached.steps.length : 4;
                  const allDone = cached ? doneNodes === totalNodes : false;

                  return (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => setActiveSkillName(cat.name)}
                      aria-pressed={isCurrentSkill}
                      className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-all"
                      style={{
                        backgroundColor: isCurrentSkill ? "#3730A3" : allDone ? "#ECFDF5" : "#F8FAFC",
                        borderColor: isCurrentSkill ? "#3730A3" : allDone ? "#059669" : "#E2E8F0",
                        color: isCurrentSkill ? "#FFFFFF" : allDone ? "#059669" : "#0F172A",
                      }}
                    >
                      <span>{cat.name}</span>
                      <span
                        className="rounded-full px-1.5 py-0.5 text-[10px] tabular-nums"
                        style={{
                          backgroundColor: isCurrentSkill ? "rgba(255,255,255,0.18)" : "#E2E8F0",
                          color: isCurrentSkill ? "#FFFFFF" : "#475569",
                        }}
                      >
                        {allDone ? "✓" : `${doneNodes}/${totalNodes}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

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
            <div className="rounded-[12px] border bg-[var(--color-paper)] p-8 text-sm" style={{ borderColor: "var(--color-mist)", color: "var(--color-graphite)" }}>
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
                  <strong>Template roadmap:</strong> This plan uses a deterministic template ({estimateLabel(roadmap.estimateSource)}). Hour figures are planning estimates, not measured time.
                </div>
              )}

              {!roadmap.saved && (
                <div
                  className="rounded-[12px] border px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
                >
                  <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                    <strong style={{ color: "var(--color-ink)" }}>Draft only:</strong> {liveMode ? "Nothing is saved to the database until you click Save." : "This sample stays in the current preview; it is not saved to your profile."}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void saveDraft(false)}
                      className="btn-glass-primary rounded-[12px] px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Save to my roadmap
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void regenerateDraft()}
                      className="btn-glass-surface rounded-[12px] px-3.5 py-2 text-xs font-semibold cursor-pointer"
                      style={{ color: "var(--color-ink)" }}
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
                      className="btn-glass-primary rounded-[10px] px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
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
              <section className="rounded-[12px] border bg-[var(--color-paper)] p-6 space-y-4" style={{ borderColor: "var(--color-mist)" }}>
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
                      onClick={() => setViewMode("map")}
                      className="rounded-[10px] border px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: viewMode === "map" ? "var(--color-ember)" : "var(--color-paper)",
                        borderColor: viewMode === "map" ? "var(--color-ember)" : "var(--color-mist)",
                        color: viewMode === "map" ? "#FFFFFF" : "var(--color-ink)",
                      }}
                    >
                      Skill Tree
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("list")}
                      className="rounded-[10px] border px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor: viewMode === "list" ? "var(--color-ember)" : "var(--color-paper)",
                        borderColor: viewMode === "list" ? "var(--color-ember)" : "var(--color-mist)",
                        color: viewMode === "list" ? "#FFFFFF" : "var(--color-ink)",
                      }}
                    >
                      List View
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

              {/* Duolingo-Style Interactive Skill Tree View */}
              {viewMode === "map" && (
                <DuolingoSkillTree
                  skillName={roadmap.skillName}
                  companyName={effectiveCompany}
                  jobTitle={effectiveJobTitle}
                  steps={roadmap.steps}
                  busy={modalBusy || busy}
                  onUpdateTask={updateTask}
                  onOpenModal={(taskId) => setActiveTaskId(taskId)}
                />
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
                            className="shrink-0 rounded-[10px] border bg-[var(--color-paper)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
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
                                  className="shrink-0 rounded-[8px] border bg-[var(--color-paper)] px-3 py-1 text-xs font-semibold"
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
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[16px] border bg-[var(--color-paper)] p-6 space-y-5 shadow-xl focus:outline-none"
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
                        color: active ? "var(--color-on-action)" : "var(--color-ink)",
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
                  className="btn-glass-primary rounded-[10px] px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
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
                        className="shrink-0 rounded-[8px] border bg-[var(--color-paper)] px-3 py-1 text-xs font-semibold"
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
