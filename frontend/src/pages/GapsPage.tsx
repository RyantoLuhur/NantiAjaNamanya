import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { WorkspaceStepper } from "../components/WorkspaceStepper";
import {
  StatusBadge,
  TONE_SOLID,
  TONE_STYLE,
  labelForGapType,
  toneForCoverage,
  toneForCoverageConfidence,
  toneForGapType,
  toneForPriority,
} from "../components/StatusBadge";
import {
  GAP_ROWS,
  ROADMAP_TASKS,
  type CoverageConfidence,
  type CoverageStatus,
  type GapRow,
  type GapType,
  type RequirementWeight,
} from "../data/previewData";
import {
  deriveSkillConfidence,
  getMarketSnapshot,
  LOW_SAMPLE_THRESHOLD,
  type BackendGapsResponse,
  type CourseItem,
  type JobPostingItem,
  type MarketSkillStat,
  type ReassessSummary,
  type SkillItem,
  type StudyYear,
} from "../types/assessment";

interface GapsPageProps {
  job: JobPostingItem | null;
  confirmedSkills: SkillItem[];
  courses: CourseItem[];
  studyYear: StudyYear;
  targetRole?: string;
  hasCurriculum: boolean;
  liveMode?: boolean;
  onNavigateStep: (step: 1 | 2 | 3 | 4 | 5) => void;
  onOpenRoadmap?: (jobId: string, skill: string) => void;
  onReassess?: () => void;
  reassessBusy?: boolean;
  reassessSummary?: ReassessSummary | null;
  onConfirmSkill?: (skillName: string) => void;
  onBackHome: () => void;
}

type Priority = "High" | "Medium" | "Low";

interface AnalyzedGap {
  skill: string;
  current: string;
  target: string;
  gapSize: number;
  priority: Priority;
  gapType: GapType;
  requirementWeight: RequirementWeight;
  demandCitation: string;
  demandPct?: number;
  priorityReason: string;
  coverage?: CoverageStatus;
  coverageConfidence?: CoverageConfidence;
  mappingReason?: string;
  courseNote?: string;
  source: "missing" | "unconfirmed";
}

const PRIORITY_RANK: Record<Priority, number> = { High: 0, Medium: 1, Low: 2 };
const LEVELS = ["None", "Beginner", "Intermediate", "Advanced"] as const;

const norm = (value: string) => value.trim().toLowerCase();

function matchGapRow(skill: string): GapRow | undefined {
  const s = norm(skill);
  return GAP_ROWS.find((row) => {
    const r = norm(row.skill);
    return r === s || r.includes(s) || s.includes(r) || r.split(" ")[0] === s.split(" ")[0];
  });
}

function demandFor(stats: MarketSkillStat[], skill: string) {
  const s = norm(skill);
  return stats.find(
    (stat) =>
      norm(stat.skill).includes(s) ||
      s.includes(norm(stat.skill).split(" ")[0]) ||
      norm(stat.skill).split(" / ")[0] === s,
  );
}

function yearNumber(year: string) {
  const value = Number.parseInt(year.replace(/\D/g, ""), 10);
  return Number.isNaN(value) ? 0 : value;
}

function courseForSkill(courses: CourseItem[], skill: string): CourseItem | undefined {
  const s = norm(skill);
  let keywords: string[];

  if (s.includes("sql")) keywords = ["sql", "database"];
  else if (s.includes("fastapi")) keywords = ["fastapi", "mlops", "deployment", "api", "serving"];
  else if (s.includes("docker")) keywords = ["docker", "container", "mlops", "devops", "deployment"];
  else if (s.includes("cloud")) keywords = ["cloud", "aws", "azure", "gcp"];
  else if (s.includes("power bi")) keywords = ["power bi", "business intelligence", "visualization"];
  else if (s.includes("a/b")) keywords = ["a/b", "experiment", "statistics"];
  else if (s.includes("pytorch")) keywords = ["pytorch", "deep learning"];
  else keywords = s.split(/[^a-z0-9]+/).filter((word) => word.length > 2).slice(0, 2);

  return courses.find((course) => {
    const title = norm(course.courseName);
    return keywords.some((keyword) => title.includes(keyword));
  });
}

function levelIndex(value: string) {
  const v = norm(value);
  for (let i = LEVELS.length - 1; i >= 0; i -= 1) {
    if (v.includes(norm(LEVELS[i]))) return i;
  }
  return 0;
}

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "source posting";
  }
}

function LevelProgress({
  current,
  target,
  gapSize,
  tone,
}: {
  current: string;
  target: string;
  gapSize: number;
  tone: "positive" | "warning" | "danger" | "neutral" | "brand";
}) {
  const currentIdx = levelIndex(current);
  const targetIdx = Math.max(levelIndex(target), currentIdx + 1);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span style={{ color: "var(--color-graphite)" }}>
          Current: <strong style={{ color: "var(--color-ink)" }}>{current}</strong>
        </span>
        <span className="tabular-nums" style={{ color: "var(--color-pewter)" }}>
          Gap: {gapSize} {gapSize === 1 ? "level" : "levels"}
        </span>
        <span style={{ color: "var(--color-graphite)" }}>
          Target: <strong style={{ color: "var(--color-ink)" }}>{target}</strong>
        </span>
      </div>
      <div
        className="flex items-center gap-1"
        role="img"
        aria-label={`Current level ${current}, target level ${target}`}
      >
        {LEVELS.map((level, index) => {
          const isCurrent = index <= currentIdx;
          const isTarget = index > currentIdx && index <= targetIdx;
          return (
            <span
              key={level}
              className="h-1.5 flex-1 rounded-full"
              style={{
                backgroundColor: isCurrent
                  ? TONE_SOLID[tone]
                  : isTarget
                    ? TONE_STYLE[tone].border
                    : "var(--color-fog)",
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export function GapsPage({
  job,
  confirmedSkills,
  courses,
  studyYear,
  targetRole,
  hasCurriculum,
  liveMode = false,
  onNavigateStep,
  onOpenRoadmap,
  onReassess,
  reassessBusy = false,
  reassessSummary = null,
  onConfirmSkill,
  onBackHome,
}: GapsPageProps) {
  const [showRoadmapPreview, setShowRoadmapPreview] = useState(false);
  const [backendAnalysis, setBackendAnalysis] = useState<BackendGapsResponse | null>(null);
  const [gapsLoading, setGapsLoading] = useState(false);
  const [gapsError, setGapsError] = useState("");

  useEffect(() => {
    if (!liveMode || !job?.id) {
      setBackendAnalysis(null);
      return;
    }
    let cancelled = false;
    setGapsLoading(true);
    setGapsError("");
    void api<BackendGapsResponse>(`/jobs/${encodeURIComponent(job.id)}/gaps`)
      .then((res) => {
        if (!cancelled) setBackendAnalysis(res);
      })
      .catch((reason: Error) => {
        if (!cancelled) setGapsError(reason.message);
      })
      .finally(() => {
        if (!cancelled) setGapsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [liveMode, job?.id]);

  const openRoadmapPreview = () => {
    setShowRoadmapPreview(true);
    window.setTimeout(() => {
      document.getElementById("roadmap-preview")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
  };

  const market = job ? getMarketSnapshot(job.roleFamily) : null;
  const sampleTotal = backendAnalysis?.sample?.n ?? market?.totalListings ?? 0;
  const sampleSource = backendAnalysis?.sample?.source ?? backendAnalysis?.sample?.provider ?? market?.source ?? "Live search";
  const samplePeriod = backendAnalysis?.sample?.period ?? backendAnalysis?.sample?.searchedAt ?? market?.period ?? "";
  const sampleScope = backendAnalysis?.sample?.scope ?? job?.searchLocation ?? "";
  const isLowSample = sampleTotal < LOW_SAMPLE_THRESHOLD;
  const validatorConfidence = backendAnalysis?.validator?.confidence ?? (isLowSample ? "Low" : "High");

  const analysis = useMemo(() => {
    if (liveMode && backendAnalysis) {
      const mapped: AnalyzedGap[] = backendAnalysis.gaps.map((g) => ({
        skill: g.skill,
        current: g.currentLevel,
        target: g.targetLevel,
        gapSize: g.gapSize ?? Math.max(levelIndex(g.targetLevel) - levelIndex(g.currentLevel), 1),
        priority: g.priority,
        gapType: g.gapType,
        requirementWeight: (g.requirementType === "Preferred" ? "Preferred" : "Required") as RequirementWeight,
        demandCitation: g.demandCitation,
        demandPct: g.demandPct ?? undefined,
        priorityReason: g.priorityReason ?? "",
        coverage: (g.coverage ?? undefined) as CoverageStatus | undefined,
        coverageConfidence: (g.coverageConfidence ?? undefined) as CoverageConfidence | undefined,
        mappingReason: g.coverageReason ?? undefined,
        courseNote: g.courseName ? `${g.courseName}${g.courseYear ? ` (${g.courseYear})` : ""}` : undefined,
        source: g.gapType === "prove" ? "unconfirmed" : "missing",
      }));
      return {
        prove: mapped.filter((g) => g.gapType === "prove"),
        learn: mapped.filter((g) => g.gapType === "learn" || g.gapType === "unclear"),
        scheduled: mapped.filter((g) => g.gapType === "scheduled"),
      };
    }

    if (!job || !market) {
      return {
        prove: [] as AnalyzedGap[],
        learn: [] as AnalyzedGap[],
        scheduled: [] as AnalyzedGap[],
      };
    }

    const isNowConfirmed = (skill: string) => {
      const found = confirmedSkills.find((s) => norm(s.name) === norm(skill));
      return found ? deriveSkillConfidence(found) !== "Low" : false;
    };

    const analyze = (skill: string, source: "missing" | "unconfirmed"): AnalyzedGap => {
      const row = matchGapRow(skill);
      const demand = demandFor(market.stats, skill);

      let priority: Priority;
      if (row) {
        priority = row.priority;
      } else if (source === "unconfirmed") {
        priority = "Medium";
      } else if (demand) {
        priority = demand.demandPct >= 50 ? "High" : demand.demandPct >= 30 ? "Medium" : "Low";
      } else {
        priority = "Medium";
      }

      // Without a curriculum there is nothing to schedule against, so a "taught later"
      // row from the preview data must not leak into a CV-only analysis.
      const baseGapType: GapType = hasCurriculum
        ? (row?.gapType ??
          (source === "unconfirmed"
            ? "prove"
            : demand?.status === "scheduled"
              ? "scheduled"
              : "learn"))
        : source === "unconfirmed"
          ? "prove"
          : "learn";

      const requirementWeight: RequirementWeight = row?.requirementWeight ?? "Required";
      // Prefer the live snapshot for the selected role so a Data Analyst target does not
      // quote AI/ML demand figures.
      const demandCitation = demand
        ? `${demand.demandPct}% of ${market.totalListings} illustrative ${market.roleLabel} postings (static sample, ${market.period})`
        : (row?.demandCitation ?? "flagged from this posting");

      const current = row?.current ?? (source === "unconfirmed" ? "CV only" : "Not evidenced");
      const target = row?.target ?? "Working proficiency";

      const matchedCourse = hasCurriculum ? courseForSkill(courses, skill) : undefined;
      const courseIsLater = matchedCourse
        ? yearNumber(matchedCourse.year ?? "") > yearNumber(studyYear)
        : false;
      const skillKey = norm(skill).split(/[^a-z0-9]+/).filter(Boolean)[0] ?? norm(skill);
      const titleNamesSkill = matchedCourse
        ? norm(matchedCourse.courseName).includes(skillKey)
        : false;

      let gapType = baseGapType;
      let coverage: CoverageStatus | undefined;
      let coverageConfidence: CoverageConfidence | undefined;
      let mappingReason: string | undefined;
      let courseNote: string | undefined;

      if (hasCurriculum) {
        if (!matchedCourse) {
          coverage = "Not found in the provided curriculum";
          coverageConfidence = "Low";
          gapType =
            baseGapType === "prove" || baseGapType === "scheduled" ? "learn" : baseGapType;
          mappingReason = `No course title matched “${skill}” in the provided curriculum. This means not found in this upload, not that the university does not teach it.`;
          courseNote = "No course title matched.";
        } else {
          courseNote = `${matchedCourse.courseName} (${matchedCourse.year})`;

          if (baseGapType === "learn" && !titleNamesSkill) {
            coverage = "Unclear";
            coverageConfidence = "Low";
            gapType = "learn";
            mappingReason = `Title match only: “${matchedCourse.courseName}” (${matchedCourse.year}) is related, but the title does not name ${skill}. Marked unclear, not “not found”.`;
          } else if (courseIsLater) {
            coverage = "Scheduled for a later year";
            coverageConfidence = "Medium";
            gapType = "scheduled";
            mappingReason = `Title match only: “${matchedCourse.courseName}” (${matchedCourse.year}). It comes after your current year, so it is not an urgent gap.`;
          } else if (baseGapType === "prove") {
            coverage = "Unclear";
            coverageConfidence = "Medium";
            gapType = "prove";
            mappingReason = `Title match only: “${matchedCourse.courseName}” (${matchedCourse.year}). A course title alone does not establish coverage or mastery. Review its learning outcomes and your evidence.`;
          } else if (baseGapType === "unclear") {
            coverage = "Unclear";
            coverageConfidence = "Low";
            gapType = "unclear";
            mappingReason = `Title match only: “${matchedCourse.courseName}” (${matchedCourse.year}). The title is broad and the upload has no syllabus detail, so coverage cannot be confirmed.`;
          } else {
            coverage = "Unclear";
            coverageConfidence = "Low";
            gapType = "learn";
            mappingReason = `Title match only: “${matchedCourse.courseName}” (${matchedCourse.year}). The title suggests the topic, but it does not name ${skill}, so exposure is not guaranteed.`;
          }
        }
      }

      return {
        skill,
        current,
        target,
        gapSize: Math.max(levelIndex(target) - levelIndex(current), 1),
        priority,
        gapType,
        requirementWeight,
        demandCitation,
        demandPct: demand?.demandPct,
        priorityReason: `${demand ? `${demand.demandPct}% demand` : "posting requirement"} × ${requirementWeight.toLowerCase()} × ${target} gap`,
        coverage,
        coverageConfidence,
        mappingReason,
        courseNote,
        source,
      };
    };

    const gaps: AnalyzedGap[] = [];
    job.missingSkills.forEach((skill) => gaps.push(analyze(skill, "missing")));
    job.unconfirmedSkills.forEach((skill) => {
      if (!isNowConfirmed(skill)) gaps.push(analyze(skill, "unconfirmed"));
    });

    gaps.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);

    return {
      prove: gaps.filter((g) => g.gapType === "prove"),
      learn: gaps.filter((g) => g.gapType === "learn" || g.gapType === "unclear"),
      scheduled: gaps.filter((g) => g.gapType === "scheduled"),
    };
  }, [liveMode, backendAnalysis, job, market, hasCurriculum, confirmedSkills, courses, studyYear]);

  const totalGaps = analysis.prove.length + analysis.learn.length + analysis.scheduled.length;
  const actionCount = analysis.prove.length + analysis.learn.length;

  const evidenced = useMemo(() => {
    if (liveMode && backendAnalysis?.evidenced) {
      return backendAnalysis.evidenced.map((item) => ({
        skill: item.skill,
        note: item.note?.trim() || "Confirmed in your profile.",
        level: item.level,
        confidence: item.confidence,
        evidenceType: item.evidenceType,
      }));
    }
    if (!job) return [];
    return job.matchedSkills.map((skill) => {
      const found = confirmedSkills.find((s) => norm(s.name) === norm(skill));
      return {
        skill,
        note: found?.evidenceNote?.trim() || "Confirmed in your profile.",
        level: found?.level,
        confidence: found ? deriveSkillConfidence(found) : "Low",
        evidenceType: found?.evidenceType,
      };
    });
  }, [liveMode, backendAnalysis, job, confirmedSkills]);

  const mappingMedium = [...analysis.prove, ...analysis.learn, ...analysis.scheduled].filter(
    (gap) => gap.coverageConfidence === "Medium",
  ).length;
  const mappingLow = [...analysis.prove, ...analysis.learn, ...analysis.scheduled].filter(
    (gap) => gap.coverageConfidence === "Low",
  ).length;

  const mappedCount = [...analysis.prove, ...analysis.learn, ...analysis.scheduled].filter(
    (gap) => gap.coverage,
  ).length;

  /* ---------------- Empty state ---------------- */
  if (!job || (!market && !backendAnalysis)) {
    return (
      <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-warm-fog)" }}>
        <WorkspaceStepper currentStep={4} onNavigateStep={onNavigateStep} onBackHome={onBackHome} />
        <main className="flex-1 py-16">
          <div className="max-w-[640px] mx-auto px-5 sm:px-8">
            <div
              className="rounded-[12px] p-8 text-center space-y-3 border"
              style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
            >
              <h1 className="text-2xl font-semibold" style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}>
                Pick a job first.
              </h1>
              <p className="text-sm" style={{ color: "var(--color-graphite)" }}>
                Gap analysis runs against one posting from Step 03.
              </p>
              <button
                type="button"
                onClick={() => onNavigateStep(3)}
                className="px-5 py-2.5 text-sm font-semibold rounded-[12px] cursor-pointer transition-opacity hover:opacity-90"
                style={{ backgroundColor: "var(--color-action)", color: "var(--color-ink)" }}
              >
                Go to Ranked Jobs
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const renderGapCard = (gap: AnalyzedGap) => {
    const tone = toneForGapType(gap.gapType);
    const priorityTone = toneForPriority(gap.priority);
    const coverageTone = gap.coverage ? toneForCoverage(gap.coverage) : "neutral";
    const confidenceTone = gap.coverageConfidence
      ? toneForCoverageConfidence(gap.coverageConfidence)
      : "neutral";

    return (
      <article
        key={`${gap.source}-${gap.skill}`}
        className="rounded-[12px] p-4 sm:p-5 border space-y-3"
        style={{
          backgroundColor: "var(--color-paper)",
          borderColor: TONE_STYLE[tone].border,
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
                {gap.skill}
              </h3>
              <StatusBadge tone={tone}>{labelForGapType(gap.gapType)}</StatusBadge>
              <StatusBadge tone={priorityTone}>
                {gap.gapType === "prove"
                  ? `${gap.priority} demand`
                  : `${gap.priority} priority`}
              </StatusBadge>
            </div>
            <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
              {gap.requirementWeight} requirement · {gap.priorityReason}
            </p>
          </div>
        </div>

        <LevelProgress current={gap.current} target={gap.target} gapSize={gap.gapSize} tone={tone} />

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <span style={{ color: "var(--color-graphite)" }}>
            Demand: <strong style={{ color: "var(--color-ink)" }}>{gap.demandCitation}</strong>
          </span>
        </div>

        {hasCurriculum && gap.coverage && (
          <div
            className="rounded-[12px] px-3.5 py-3 space-y-1.5"
            style={{ backgroundColor: "var(--color-warm-fog)" }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone={coverageTone}>{gap.coverage}</StatusBadge>
              {gap.coverageConfidence && (
                <StatusBadge tone={confidenceTone}>
                  {gap.coverageConfidence} confidence
                </StatusBadge>
              )}
              <span className="text-[11px] font-medium" style={{ color: "var(--color-graphite)" }}>
                {gap.courseNote}
              </span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>
              {gap.mappingReason}
            </p>
          </div>
        )}

        {gap.gapType === "prove" && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onConfirmSkill?.(gap.skill)}
              className="text-[11px] font-semibold px-3 py-1.5 rounded-[12px] border cursor-pointer transition-colors"
              style={{
                backgroundColor: "var(--color-warning-50)",
                borderColor: "var(--color-warning-100)",
                color: "var(--color-warning)",
              }}
            >
              Confirm level
            </button>
            <button
              type="button"
              onClick={() => onNavigateStep(2)}
              className="text-[11px] font-semibold px-3 py-1.5 rounded-[12px] border cursor-pointer transition-colors"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
                color: "var(--color-ink)",
              }}
            >
              Link project
            </button>
            {job && onOpenRoadmap && (
              <button
                type="button"
                onClick={() => onOpenRoadmap(job.id, gap.skill)}
                className="text-[11px] font-semibold px-3 py-1.5 rounded-[12px] cursor-pointer transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--color-action)",
                  color: "var(--color-on-action)",
                }}
              >
                Show roadmap
              </button>
            )}
            <span className="text-[11px]" style={{ color: "var(--color-graphite)" }}>
              {hasCurriculum && gap.coverage === "Covered"
                ? "The course covered it; your level is not evidenced yet."
                : "Mentioned on your CV; confirm it or link a project as evidence."}
            </span>
          </div>
        )}

        {(gap.gapType === "learn" || gap.gapType === "unclear") && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => (job && onOpenRoadmap ? onOpenRoadmap(job.id, gap.skill) : openRoadmapPreview())}
              className="text-[11px] font-semibold px-3 py-1.5 rounded-[12px] border cursor-pointer transition-colors"
              style={{
                backgroundColor: "var(--color-action)",
                borderColor: "var(--color-ember)",
                color: "var(--color-on-action)",
              }}
            >
              Show roadmap
            </button>
            {gap.gapType === "unclear" && (
              <span className="text-[11px]" style={{ color: "var(--color-graphite)" }}>
                Review the course outline before treating this as a self-study gap.
              </span>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-warm-fog)" }}>
      <WorkspaceStepper currentStep={4} onNavigateStep={onNavigateStep} onBackHome={onBackHome} />

      <main className="flex-1 pt-12 pb-10 sm:pt-16 sm:pb-14">
        <div className="max-w-[1000px] mx-auto px-5 sm:px-8 space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                Step 04 · Career Gap Analysis
              </p>
              <h1
                className="text-4xl sm:text-5xl font-semibold leading-[1.02]"
                style={{ color: "var(--color-ink)", letterSpacing: "-0.03em" }}
              >
                Career Gap Analysis
              </h1>
              <p className="text-sm leading-relaxed max-w-[70ch]" style={{ color: "var(--color-graphite)" }}>
                Target: <strong style={{ color: "var(--color-ink)" }}>{job.title}</strong> at{" "}
                <strong style={{ color: "var(--color-ink)" }}>{job.company}</strong> · {job.matchScore}% profile-to-requirement match (not hiring probability)
                {targetRole?.trim() ? ` · aimed at ${targetRole}` : ""}.
                {hasCurriculum
                  ? " Course coverage is mapped below."
                  : " Add a curriculum in Step 01 to separate later-year coursework."}
              </p>
            </div>
            {liveMode && onReassess && (
              <button
                type="button"
                disabled={reassessBusy}
                onClick={onReassess}
                className="rounded-[12px] border px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                  color: "var(--color-ink)",
                }}
              >
                {reassessBusy ? "Reassessing…" : "Reassess"}
              </button>
            )}
          </div>

          {gapsLoading && (
            <div className="rounded-[12px] border bg-[var(--color-paper)] px-4 py-3 text-xs" style={{ borderColor: "var(--color-mist)", color: "var(--color-graphite)" }}>
              Loading gap analysis from backend…
            </div>
          )}
          {gapsError && (
            <div className="rounded-[12px] border px-4 py-3 text-xs" style={{ backgroundColor: "var(--color-danger-50)", borderColor: "var(--color-danger-100)", color: "var(--color-danger)" }}>
              {gapsError}
            </div>
          )}
          {reassessSummary && (
            <div className="rounded-[12px] border px-4 py-3 text-xs space-y-1" style={{ backgroundColor: "var(--color-positive-50)", borderColor: "var(--color-positive-100)", color: "var(--color-positive)" }}>
              <p className="font-semibold">Reassessment summary</p>
              <p>{reassessSummary.summary}</p>
            </div>
          )}

          {/* Compact summary: one line, no oversized zero tiles */}
          <div
            className="rounded-[12px] px-5 py-4 border flex flex-wrap items-center gap-x-6 gap-y-3"
            style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
          >
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-semibold tabular-nums" style={{ color: "var(--color-ink)" }}>
                {totalGaps}
              </span>
              <span className="text-xs" style={{ color: "var(--color-graphite)" }}>
                requirements to review
              </span>
            </div>

            <div className="h-8 w-px hidden sm:block" style={{ backgroundColor: "var(--color-mist)" }} />

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5" style={{ color: "var(--color-warning)" }}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--color-warning)" }} />
                {analysis.prove.length} to prove
              </span>
              <span className="inline-flex items-center gap-1.5" style={{ color: "var(--color-danger)" }}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--color-danger)" }} />
                {analysis.learn.length} to learn
              </span>
              <span className="inline-flex items-center gap-1.5" style={{ color: "var(--color-graphite)" }}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--color-steel)" }} />
                {analysis.scheduled.length} taught later
              </span>
            </div>

            <span className="ml-auto text-[11px]" style={{ color: "var(--color-pewter)" }}>
              {actionCount} need action
            </span>
          </div>

          {/* Evidence validator strip */}
          <div
            className="rounded-[12px] px-4 py-3 border flex flex-wrap items-center gap-x-5 gap-y-2 text-xs"
            style={{
              backgroundColor: "var(--color-paper)",
              borderColor: "var(--color-mist)",
              color: "var(--color-graphite)",
            }}
          >
            <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: "var(--color-positive)" }}>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: "var(--color-positive)" }} />
              {liveMode ? `Validator: ${validatorConfidence}` : "Illustrative evidence"}
            </span>
            <span>
              N = {sampleTotal} listings (threshold {LOW_SAMPLE_THRESHOLD}+){sampleScope ? ` · ${sampleScope}` : ""}
            </span>
            <span>
              {hasCurriculum
                ? `${mappedCount} requirements checked · ${mappingMedium} medium · ${mappingLow} low confidence`
                : "Curriculum not provided"}
            </span>
            {hasCurriculum && mappingLow > 0 && (
              <span style={{ color: "var(--color-warning)" }}>
                {mappingLow} need syllabus review
              </span>
            )}
            <span className="ml-auto">
              Source: <strong style={{ color: "var(--color-ink)" }}>{liveMode ? hostnameOf(job.originalUrl) : "Static sample"}</strong>
            </span>
          </div>

          {/* Needs proof */}
          {analysis.prove.length > 0 && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
                  Needs proof
                </h2>
                <span className="text-xs" style={{ color: "var(--color-graphite)" }}>
                  Course covered it — evidence is missing
                </span>
              </div>
              <div className="space-y-3">{analysis.prove.map(renderGapCard)}</div>
            </section>
          )}

          {/* Needs learning */}
          {analysis.learn.length > 0 && (
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
                  Needs learning
                </h2>
                <span className="text-xs" style={{ color: "var(--color-graphite)" }}>
                  Not yet covered by completed coursework
                </span>
              </div>
              <div className="space-y-3">{analysis.learn.map(renderGapCard)}</div>
            </section>
          )}

          {/* Taught later */}
          {hasCurriculum && analysis.scheduled.length > 0 && (
            <section
              className="rounded-[12px] p-4 sm:p-5 border space-y-2.5"
              style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
                  Coming in your curriculum
                </h2>
                <span className="text-xs" style={{ color: "var(--color-graphite)" }}>
                  Scheduled in a later year · not urgent self-study gaps
                </span>
              </div>
              <ul className="space-y-2">
                {analysis.scheduled.map((gap) => (
                  <li
                    key={`sched-${gap.skill}`}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <span className="font-semibold" style={{ color: "var(--color-ink)" }}>
                        {gap.skill}
                      </span>
                      {gap.coverage && (
                        <StatusBadge tone={toneForCoverage(gap.coverage)}>{gap.coverage}</StatusBadge>
                      )}
                    </span>
                    <span style={{ color: "var(--color-graphite)" }}>
                      {gap.courseNote} · {gap.demandCitation}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Skills the score already credits, with the evidence behind each one */}
          {evidenced.length > 0 && (
            <section
              className="rounded-[12px] p-4 sm:p-5 border space-y-2.5"
              style={{ backgroundColor: "var(--color-positive-50)", borderColor: "var(--color-positive-100)" }}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
                  Counted in your match
                </h2>
                <span className="text-xs font-semibold" style={{ color: "var(--color-positive)" }}>
                  {evidenced.length} skills · evidence shown
                </span>
              </div>
              <ul className="space-y-1.5">
                {evidenced.map((item) => (
                  <li key={item.skill} className="flex items-start gap-2 text-xs">
                    <svg
                      width="13"
                      height="13"
                      viewBox="0 0 14 14"
                      fill="none"
                      aria-hidden="true"
                      className="mt-0.5 shrink-0"
                      style={{ color: "var(--color-positive)" }}
                    >
                      <circle cx="7" cy="7" r="6" stroke="currentColor" strokeWidth="1.4" />
                      <path
                        d="m4.4 7.1 1.7 1.7 3.5-3.6"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span style={{ color: "var(--color-graphite)" }}>
                      <strong style={{ color: "var(--color-ink)" }}>{item.skill}</strong>
                      {item.level ? ` · ${item.level}` : ""}
                      {item.evidenceType ? ` · ${item.evidenceType}` : ""} — {item.note}
                      <span className="ml-1.5 inline-block">
                        <StatusBadge
                          tone={
                            item.confidence === "High"
                              ? "positive"
                              : item.confidence === "Medium"
                                ? "warning"
                                : "danger"
                          }
                        >
                          {item.confidence} confidence
                        </StatusBadge>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Progressive disclosure: method + evidence */}
          <details
            className="rounded-[12px] p-4 sm:p-5 border"
            style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
          >
            <summary
              className="text-sm font-semibold cursor-pointer select-none"
              style={{ color: "var(--color-ink)" }}
            >
              How priority, coverage, and evidence work
            </summary>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs" style={{ color: "var(--color-graphite)" }}>
              <div className="space-y-1">
                <p className="font-semibold" style={{ color: "var(--color-ink)" }}>Priority</p>
                <p>
                  Demand × requirement weight × gap size, with a prerequisite adjustment. Each card
                  shows the exact inputs used for that gap.
                </p>
              </div>
              {hasCurriculum && (
                <div className="space-y-1">
                  <p className="font-semibold" style={{ color: "var(--color-ink)" }}>Coverage</p>
                  <p>
                    Covered, scheduled later, not found, or unclear. The upload is read as course
                    title + year only; every mapping shows a confidence label and a short reason.
                    Later-year courses are not urgent gaps.
                  </p>
                </div>
              )}
              <div className="space-y-1">
                <p className="font-semibold" style={{ color: "var(--color-ink)" }}>Evidence</p>
                <p>
                  Scored against {confirmedSkills.length} reviewed skills. N = {sampleTotal}{" "}
                  listings · {sampleSource}{samplePeriod ? `, ${samplePeriod}` : ""} · Confidence {validatorConfidence}
                  {isLowSample ? " (low sample)" : ""}.
                </p>
              </div>
            </div>
          </details>

          {/* Scoped roadmap preview */}
          {showRoadmapPreview && (
            <div
              id="roadmap-preview"
              className="rounded-[12px] p-4 sm:p-5 space-y-3 border"
              style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-ember-200)" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
                    Roadmap preview
                  </h2>
                  <p className="text-[11px]" style={{ color: "var(--color-graphite)" }}>
                    Starts with the gaps that need proof or learning. Full phases arrive in Step 05.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRoadmapPreview(false)}
                  className="text-xs font-medium underline underline-offset-2 cursor-pointer"
                  style={{ color: "var(--color-graphite)" }}
                >
                  Close
                </button>
              </div>
              <ol className="space-y-2 text-xs">
                {ROADMAP_TASKS.map((task) => (
                  <li key={task.phase} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-semibold" style={{ color: "var(--color-ink)" }}>
                      {task.phase}
                    </span>
                    <span style={{ color: "var(--color-graphite)" }}>{task.title}</span>
                    <span style={{ color: "var(--color-pewter)" }}>· {task.duration}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Action bar */}
          <div
            className="rounded-[12px] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 border"
            style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}
          >
            <button
              type="button"
              onClick={() => onNavigateStep(3)}
              className="px-4 py-2.5 text-sm font-medium rounded-[12px] border transition-colors cursor-pointer"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
                color: "var(--color-ink)",
              }}
            >
              Back to Ranked Jobs
            </button>

            <button
              type="button"
              onClick={() => {
                if (showRoadmapPreview) {
                  setShowRoadmapPreview(false);
                } else {
                  openRoadmapPreview();
                }
              }}
              aria-expanded={showRoadmapPreview}
              aria-controls="roadmap-preview"
              className="px-6 py-2.5 text-sm font-semibold rounded-[12px] transition-opacity hover:opacity-90 cursor-pointer"
              style={{ backgroundColor: "var(--color-action)", color: "var(--color-ink)" }}
            >
              {showRoadmapPreview ? "Hide roadmap preview" : "Build my roadmap"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
