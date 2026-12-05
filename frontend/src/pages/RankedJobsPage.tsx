import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api } from "../api/client";
import { WorkspaceStepper } from "../components/WorkspaceStepper";
import {
  StatusBadge,
  TONE_SOLID,
  TONE_STYLE,
  toneForMarketStatus,
} from "../components/StatusBadge";
import {
  computeJobMatch,
  getMarketSnapshot,
  INITIAL_RANKED_JOBS,
  LOW_SAMPLE_THRESHOLD,
  type JobPostingItem,
  type MarketSnapshotMeta,
  type ReassessSummary,
  type SkillItem,
} from "../types/assessment";

interface RankedJobsPageProps {
  targetRole?: string;
  locationPreference?: string;
  confirmedSkills: SkillItem[];
  selectedJobId: string;
  onSelectJobId: (jobId: string) => void;
  onNavigateStep: (step: 1 | 2 | 3 | 4 | 5) => void;
  onSearchJobs?: (targetRole: string, locationPreference: string) => void | Promise<void>;
  searchBusy?: boolean;
  searchStatus?: string;
  searchError?: string;
  hasSearched?: boolean;
  liveMode?: boolean;
  onAnalyzeGaps?: (job: JobPostingItem) => void;
  onReassess?: () => void;
  reassessBusy?: boolean;
  reassessSummary?: ReassessSummary | null;
  onConfirmSkill?: (skillName: string) => void;
  onBackHome: () => void;
  sampleNotice?: string | null;
  jobsOverride?: JobPostingItem[] | null;
  marketOverride?: MarketSnapshotMeta;
  emptyResultsMessage?: string;
  curriculumOnly?: boolean;
  onAddCv?: () => void;
}

function dateValue(value: string) {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "original posting";
  }
}

const MARKET_LEGEND = [
  { label: "Matched", tone: "positive" as const },
  { label: "Needs proof", tone: "warning" as const },
  { label: "Needs learning", tone: "danger" as const },
  { label: "Taught later", tone: "neutral" as const },
  { label: "Unclear mapping", tone: "warning" as const },
];

function CompanyLogo({
  company,
  logoUrl,
  accentBg = "#EEF2FF",
  accentText = "#3730A3",
  size = "md",
}: {
  company: string;
  logoUrl?: string;
  accentBg?: string;
  accentText?: string;
  size?: "md" | "lg";
}) {
  const dims = size === "lg" ? "w-14 h-14 rounded-[14px] text-lg" : "w-11 h-11 rounded-[12px] text-sm";
  const initials = company
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`${company} logo`}
        className={`${dims} object-contain border shrink-0 bg-white p-1.5`}
        style={{ borderColor: "var(--color-mist)" }}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dims} border flex items-center justify-center font-semibold shrink-0 tracking-tight`}
      style={{
        backgroundColor: accentBg,
        color: accentText,
        borderColor: "var(--color-mist)",
      }}
    >
      {initials || "CO"}
    </div>
  );
}

export function RankedJobsPage({
  targetRole,
  locationPreference,
  confirmedSkills,
  selectedJobId,
  onSelectJobId,
  onNavigateStep,
  onSearchJobs,
  searchBusy = false,
  searchStatus = "",
  searchError = "",
  hasSearched = true,
  liveMode = false,
  onAnalyzeGaps,
  onReassess,
  reassessBusy = false,
  reassessSummary = null,
  onConfirmSkill,
  onBackHome,
  sampleNotice = null,
  jobsOverride,
  marketOverride,
  emptyResultsMessage,
  curriculumOnly = false,
  onAddCv,
}: RankedJobsPageProps) {
  const [roleInput, setRoleInput] = useState(targetRole ?? "");
  const [locationInput, setLocationInput] = useState(locationPreference ?? "");
  const [hasManuallyToggledVerified, setHasManuallyToggledVerified] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [showSavedOnly, setShowSavedOnly] = useState(false);

  const owner = liveMode ? sessionStorage.getItem("careerradar:userId") : null;
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [bookmarkError, setBookmarkError] = useState("");
  useEffect(() => {
    if (!owner) return;
    let current = true;
    setBookmarkBusy(true);
    api<{ jobs: { id: string }[] }>(`/users/${owner}/library`)
      .then(library => { if (current) setSavedIds(library.jobs.map(job => job.id)); })
      .catch(err => { if (current) setBookmarkError(err.message); })
      .finally(() => { if (current) setBookmarkBusy(false); });
    return () => { current = false; };
  }, [owner]);

  const toggleSaveJob = async (jobId: string) => {
    if (liveMode) {
      if (!owner) return;
      setBookmarkBusy(true);
      setBookmarkError("");
      try {
        await api(`/users/${owner}/saved-jobs/${jobId}`, { method: savedIds.includes(jobId) ? "DELETE" : "PUT" });
      } catch (err) {
        setBookmarkError((err as Error).message);
        return;
      } finally {
        setBookmarkBusy(false);
      }
    }
    setSavedIds((prev) => (prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [...prev, jobId]));
  };

  const hideJob = (jobId: string) => {
    setHiddenIds((prev) => (prev.includes(jobId) ? prev : [...prev, jobId]));
  };

  useEffect(() => {
    setRoleInput(targetRole ?? "");
  }, [targetRole]);

  useEffect(() => {
    setLocationInput(locationPreference ?? "");
  }, [locationPreference]);

  // Default: hide unverifiable/expired postings per user preference
  const [onlyVerified, setOnlyVerified] = useState(() =>
    Boolean(jobsOverride) && jobsOverride!.some((job) => job.validationStatus === "Verified active"),
  );

  useEffect(() => {
    if (!hasManuallyToggledVerified && jobsOverride) {
      setOnlyVerified(jobsOverride.some((job) => job.validationStatus === "Verified active"));
    }
  }, [jobsOverride, hasManuallyToggledVerified]);

  const canSearch = Boolean(roleInput.trim() && locationInput.trim()) && !searchBusy;

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canSearch || !onSearchJobs) return;
    setHasManuallyToggledVerified(false);
    void onSearchJobs(roleInput.trim(), locationInput.trim());
  };

  const computedJobs = useMemo(() => {
    if (!hasSearched) return [];
    const baseJobs = jobsOverride !== undefined ? (jobsOverride ?? []) : INITIAL_RANKED_JOBS;
    return baseJobs
      .map((job) => (jobsOverride !== undefined ? job : computeJobMatch(job, confirmedSkills)))
      .sort(
        (a, b) =>
          Number(b.validationStatus === "Verified active") -
            Number(a.validationStatus === "Verified active") ||
          b.matchScore - a.matchScore ||
          dateValue(b.dateFound) - dateValue(a.dateFound) ||
          a.title.localeCompare(b.title),
      );
  }, [confirmedSkills, jobsOverride, hasSearched]);

  const { topUnconfirmedSkill, topUnconfirmedCount } = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const job of computedJobs) {
      const seen = new Set<string>();
      for (const skill of job.unconfirmedSkills) {
        const key = skill.trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const existing = counts.get(key);
        if (existing) existing.count += 1;
        else counts.set(key, { label: skill, count: 1 });
      }
    }
    let bestLabel = "";
    let bestCount = 0;
    for (const entry of counts.values()) {
      if (entry.count > bestCount) {
        bestLabel = entry.label;
        bestCount = entry.count;
      }
    }
    return { topUnconfirmedSkill: bestLabel, topUnconfirmedCount: bestCount };
  }, [computedJobs]);

  const baseVisibleJobs = onlyVerified
    ? computedJobs.filter((j) => j.validationStatus === "Verified active")
    : computedJobs;

  const visibleJobs = baseVisibleJobs.filter((j) => {
    if (hiddenIds.includes(j.id)) return false;
    if (showSavedOnly && !savedIds.includes(j.id)) return false;
    return true;
  });

  const selectedJob =
    visibleJobs.find((j) => j.id === selectedJobId) ?? visibleJobs[0] ?? computedJobs[0] ?? null;

  const unverifiableCount = computedJobs.filter(
    (j) => j.validationStatus !== "Verified active",
  ).length;

  const market = selectedJob
    ? marketOverride ?? getMarketSnapshot(selectedJob.roleFamily)
    : marketOverride ?? null;
  const isLowSample = market ? market.totalListings < LOW_SAMPLE_THRESHOLD : false;
  const validatorConfidence = market
    ? market.validatorConfidence ?? (isLowSample ? "Low" : "High")
    : "Low";
  const showResults = hasSearched && !searchBusy && computedJobs.length > 0 && Boolean(selectedJob);

  return (
    <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-warm-fog)" }}>
      <WorkspaceStepper
        currentStep={3}
        onNavigateStep={onNavigateStep}
        onBackHome={onBackHome}
        curriculumOnly={curriculumOnly}
      />

      <main className="flex-1 pt-12 pb-10 sm:pt-16 sm:pb-14">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 space-y-6">
          {/* Page Header */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                {curriculumOnly
                  ? "Step 03 · Curriculum & Market Insights"
                  : "Step 03 · Ranked Jobs & Market Snapshot"}
              </p>
              <h1
                className="text-4xl sm:text-5xl font-semibold leading-[1.02]"
                style={{ color: "var(--color-ink)", letterSpacing: "-0.03em" }}
              >
                {curriculumOnly ? "Curriculum vs Job Market" : "Ranked Job Postings"}
              </h1>
              <p className="text-sm leading-relaxed max-w-[68ch]" style={{ color: "var(--color-graphite)" }}>
                {curriculumOnly ? (
                  showResults ? (
                    <>
                      Estimated curriculum coverage from your uploaded course titles
                      {targetRole?.trim() ? (
                        <>
                          {" "}
                          for <strong style={{ color: "var(--color-ink)" }}>{targetRole}</strong>
                        </>
                      ) : null}
                      {locationPreference?.trim() ? (
                        <>
                          {" "}
                          in <strong style={{ color: "var(--color-ink)" }}>{locationPreference}</strong>
                        </>
                      ) : null}
                      . Ranked by programme coverage, not personal skill mastery.
                    </>
                  ) : (
                    <>
                      Enter a target role and location to measure how well your uploaded{" "}
                      <strong style={{ color: "var(--color-ink)" }}>university curriculum</strong> covers live job requirements.
                    </>
                  )
                ) : showResults ? (
                  <>
                    Scored against {confirmedSkills.length} reviewed skills
                    {targetRole?.trim() ? (
                      <>
                        {" "}
                        for <strong style={{ color: "var(--color-ink)" }}>{targetRole}</strong>
                      </>
                    ) : null}
                    {locationPreference?.trim() ? (
                      <>
                        {" "}
                        in <strong style={{ color: "var(--color-ink)" }}>{locationPreference}</strong>
                      </>
                    ) : null}
                    . Ranked by match score, then most recent posting. Select a card to set the target for gap analysis.
                  </>
                ) : (
                  <>
                    Enter your target role and preferred location to search and score live job postings against your{" "}
                    <strong style={{ color: "var(--color-ink)" }}>{confirmedSkills.length} reviewed skills</strong>.
                  </>
                )}
              </p>
            </div>

            {showResults && (
              <div className="flex flex-wrap items-center gap-2.5">
                {onReassess && (
                  <button
                    type="button"
                    disabled={reassessBusy || searchBusy}
                    onClick={onReassess}
                    className="rounded-[12px] border px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    style={{
                      backgroundColor: "var(--color-paper)",
                      borderColor: "var(--color-mist)",
                      color: "var(--color-ink)",
                    }}
                  >
                    {reassessBusy ? "Reassessing…" : "Reassess"}
                  </button>
                )}
                <label
                  className="inline-flex items-center gap-2 text-xs font-medium px-3.5 py-2 rounded-[12px] border cursor-pointer"
                  style={{
                    backgroundColor: "var(--color-paper)",
                    borderColor: "var(--color-mist)",
                    color: "var(--color-ink)",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={onlyVerified}
                    onChange={(e) => {
                      setHasManuallyToggledVerified(true);
                      setOnlyVerified(e.target.checked);
                    }}
                    className="cursor-pointer"
                    style={{ accentColor: "var(--color-ember)" }}
                  />
                  <span>Hide unverifiable postings ({unverifiableCount})</span>
                </label>
              </div>
            )}
          </div>

          {/* Job Search Card */}
          <section
            aria-label="Job search criteria"
            className="rounded-[12px] overflow-hidden border"
            style={{
              backgroundColor: "var(--color-paper)",
              borderColor: "var(--color-mist)",
            }}
          >
            <div className="h-0.5 w-full" style={{ backgroundColor: "var(--color-fog)" }}>
              <div
                className={`h-full transition-all duration-300 ${searchBusy ? "animate-pulse" : ""}`}
                style={{
                  width: searchBusy
                    ? "100%"
                    : canSearch
                      ? "100%"
                      : roleInput.trim() || locationInput.trim()
                        ? "50%"
                        : "18%",
                  backgroundColor: canSearch || searchBusy ? "var(--color-ember)" : "var(--color-action)",
                }}
              />
            </div>

            <form onSubmit={handleSearchSubmit} className="p-5 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-5 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="target-role-input"
                      className="text-sm font-semibold"
                      style={{ color: "var(--color-ink)" }}
                    >
                      Target Role
                    </label>
                    <span className="text-xs" style={{ color: "var(--color-pewter)" }}>
                      Required · Any major or field
                    </span>
                  </div>
                  <input
                    id="target-role-input"
                    type="text"
                    value={roleInput}
                    onChange={(e) => setRoleInput(e.target.value)}
                    disabled={searchBusy}
                    placeholder="e.g. UX Designer, Financial Analyst, AI Engineer"
                    className="w-full rounded-[12px] px-4 py-2.5 text-sm border focus:outline-none focus:border-[var(--color-ember)] disabled:opacity-60"
                    style={{
                      backgroundColor: "var(--color-paper)",
                      borderColor: "var(--color-mist)",
                      color: "var(--color-ink)",
                    }}
                  />
                </div>

                <div className="md:col-span-5 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="location-preference"
                      className="text-sm font-semibold"
                      style={{ color: "var(--color-ink)" }}
                    >
                      Search location
                    </label>
                    <span className="text-xs" style={{ color: "var(--color-pewter)" }}>
                      Required
                    </span>
                  </div>
                  <input
                    id="location-preference"
                    type="text"
                    value={locationInput}
                    onChange={(e) => setLocationInput(e.target.value)}
                    disabled={searchBusy}
                    placeholder="Country, city, region, worldwide, or remote"
                    className="w-full rounded-[12px] px-4 py-2.5 text-sm border focus:outline-none focus:border-[var(--color-ember)] disabled:opacity-60"
                    style={{
                      backgroundColor: "var(--color-paper)",
                      borderColor: "var(--color-mist)",
                      color: "var(--color-ink)",
                    }}
                  />
                </div>

                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={!canSearch}
                    className="btn-glass-primary w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-[12px] cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {searchBusy ? (
                      <>
                        <span
                          className="inline-block w-3.5 h-3.5 border-2 border-transparent border-t-current rounded-full animate-spin"
                          aria-hidden="true"
                        />
                        <span>Searching…</span>
                      </>
                    ) : (
                      <>
                        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                          <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" />
                          <path d="m10.75 10.75 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                        </svg>
                        <span>Search</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p style={{ color: "var(--color-pewter)" }}>
                  {liveMode
                    ? "Role and location used for the live job search and assessment."
                    : "Role and location used to rank matching postings against your confirmed profile."}
                </p>
                {searchBusy && searchStatus && (
                  <span className="font-medium tabular-nums" style={{ color: "var(--color-ember)" }}>
                    {searchStatus}
                  </span>
                )}
              </div>

              {liveMode && <a className="underline" href="/account">My workspace</a>}
              {bookmarkError && <p role="alert">{bookmarkError}</p>}
              {searchError && (
                <div
                  role="alert"
                  className="rounded-[12px] px-4 py-3 border text-xs font-medium"
                  style={{
                    backgroundColor: "var(--color-danger-50)",
                    borderColor: "var(--color-danger-100)",
                    color: "var(--color-danger)",
                  }}
                >
                  {searchError}
                </div>
              )}
            </form>
          </section>

          {showResults && sampleNotice && (
            <div
              role="status"
              className="rounded-[12px] px-4 py-3 border text-xs font-medium"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
                color: "var(--color-graphite)",
              }}
            >
              {sampleNotice}
            </div>
          )}

          {searchBusy && (
            <section
              aria-live="polite"
              className="rounded-[12px] p-8 sm:p-10 border flex flex-col items-center justify-center text-center gap-3"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
              }}
            >
              <span
                className="inline-block w-6 h-6 border-2 border-transparent border-t-current rounded-full animate-spin"
                style={{ color: "var(--color-ember)" }}
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 className="text-lg font-semibold" style={{ color: "var(--color-ink)" }}>
                  Searching &amp; ranking job postings…
                </h2>
                <p className="text-xs max-w-[54ch] leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                  {searchStatus ||
                    `Finding active postings for ${roleInput.trim() || "your target role"} in ${locationInput.trim() || "your chosen location"} and scoring against your ${confirmedSkills.length} reviewed skills.`}
                </p>
              </div>
            </section>
          )}

          {!hasSearched && !searchBusy && (
            <>
              <section
                className="rounded-[12px] p-8 sm:p-10 border flex flex-col items-center justify-center text-center gap-3"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <div
                  className="h-10 w-10 rounded-[12px] border flex items-center justify-center"
                  style={{
                    backgroundColor: "var(--color-fog)",
                    borderColor: "var(--color-mist)",
                    color: "var(--color-ember)",
                  }}
                >
                  <svg width="18" height="18" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.4" />
                    <path d="m10.75 10.75 3 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                  </svg>
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold" style={{ color: "var(--color-ink)" }}>
                    Ready to search matching jobs
                  </h2>
                  <p className="text-xs max-w-[56ch] leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                    Your profile with <strong style={{ color: "var(--color-ink)" }}>{confirmedSkills.length} confirmed skills</strong>{" "}
                    is saved. Fill in a Target Role and Search location above, then click{" "}
                    <strong style={{ color: "var(--color-ink)" }}>Search</strong> to rank job postings and build your market snapshot.
                  </p>
                </div>
              </section>

              <div
                className="rounded-[12px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                  Need to adjust your extracted skills or courses first?
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateStep(2)}
                  className="px-4 py-2.5 text-sm font-medium rounded-[12px] border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: "var(--color-paper)",
                    borderColor: "var(--color-mist)",
                    color: "var(--color-ink)",
                  }}
                >
                  Back to Confirmation
                </button>
              </div>
            </>
          )}

          {hasSearched && !searchBusy && computedJobs.length === 0 && (
            <>
              <section
                className="rounded-[12px] p-8 sm:p-10 border space-y-2"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <h2 className="text-xl font-semibold" style={{ color: "var(--color-ink)" }}>
                  No matching jobs found
                </h2>
                <p className="text-sm leading-relaxed max-w-[66ch]" style={{ color: "var(--color-graphite)" }}>
                  {emptyResultsMessage ||
                    "The live assessment completed, but no verified job postings were returned for this role and location. Try a broader search location or another target role above."}
                </p>
              </section>

              <div
                className="rounded-[12px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                  Update your search criteria above or return to edit your profile.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateStep(2)}
                  className="px-4 py-2.5 text-sm font-medium rounded-[12px] border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: "var(--color-paper)",
                    borderColor: "var(--color-mist)",
                    color: "var(--color-ink)",
                  }}
                >
                  Back to Confirmation
                </button>
              </div>
            </>
          )}

          {showResults && selectedJob && market && (
            <>

          {reassessSummary && (
            <div
              className="rounded-[12px] px-4 py-3 border space-y-1 text-xs"
              style={{
                backgroundColor: "var(--color-positive-50)",
                borderColor: "var(--color-positive-100)",
                color: "var(--color-positive)",
              }}
            >
              <p className="font-semibold">Reassessment complete</p>
              <p>{reassessSummary.summary}</p>
            </div>
          )}

          {/* Shared evidence gap across multiple postings (CV mode only) */}
          {!curriculumOnly && topUnconfirmedCount >= 2 && topUnconfirmedSkill && (
            <div
              className="rounded-[12px] px-4 py-3 border flex flex-wrap items-center justify-between gap-3"
              style={{
                backgroundColor: "var(--color-warning-50)",
                borderColor: "var(--color-warning-100)",
              }}
            >
              <p className="text-xs leading-relaxed" style={{ color: "var(--color-warning)" }}>
                <strong>{topUnconfirmedSkill} is still unconfirmed in {topUnconfirmedCount} postings.</strong>{" "}
                Confirming it or linking a project raises every match at once.
              </p>
              <button
                type="button"
                onClick={() => onConfirmSkill?.(topUnconfirmedSkill)}
                className="text-xs font-semibold px-3 py-1.5 rounded-[12px] cursor-pointer transition-opacity hover:opacity-90"
                style={{ backgroundColor: "var(--color-warning)", color: "var(--color-on-action)" }}
              >
                Confirm {topUnconfirmedSkill}
              </button>
            </div>
          )}

          {/* 2-Column Workbench */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 cols: Ranked Job Postings */}
            <section className="lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium" style={{ color: "var(--color-graphite)" }}>
                    Showing {visibleJobs.length} postings · Best match first
                  </span>
                  <button
                    type="button"
                    aria-pressed={showSavedOnly}
                    onClick={() => setShowSavedOnly((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer transition-colors"
                    style={{
                      backgroundColor: showSavedOnly ? "var(--color-ember)" : "var(--color-paper)",
                      borderColor: showSavedOnly ? "var(--color-ember)" : "var(--color-mist)",
                      color: showSavedOnly ? "#FFFFFF" : "var(--color-ink)",
                    }}
                  >
                    <span>{showSavedOnly ? "Showing saved" : "Saved jobs"}</span>
                    <span className="tabular-nums opacity-80">({computedJobs.filter(job => savedIds.includes(job.id)).length})</span>
                  </button>
                  {hiddenIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setHiddenIds([])}
                      className="text-xs underline underline-offset-2 cursor-pointer"
                      style={{ color: "var(--color-pewter)" }}
                    >
                      Restore hidden ({hiddenIds.length})
                    </button>
                  )}
                </div>
                <span className="text-xs" style={{ color: "var(--color-pewter)" }}>
                  Profile-to-requirement match, not hiring probability.
                </span>
              </div>

              {visibleJobs.length === 0 ? (
                <div
                  className="rounded-[12px] p-8 text-center border space-y-3"
                  style={{
                    backgroundColor: "var(--color-paper)",
                    borderColor: "var(--color-mist)",
                  }}
                >
                  <p className="text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                    No verified active postings match this filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => setOnlyVerified(false)}
                    className="text-xs font-semibold underline underline-offset-2 cursor-pointer"
                    style={{ color: "var(--color-ember)" }}
                  >
                    Show all postings including unverifiable
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleJobs.map((job) => {
                    const isSelected = job.id === selectedJob.id;
                    const isUnverifiable = job.validationStatus !== "Verified active";
                    const validationLabel = job.validationStatus === "Static sample" ? "Static sample" : job.validationStatus.startsWith("Expired")
                      ? "Expired"
                      : job.validationStatus.startsWith("Inaccessible")
                        ? "Inaccessible"
                        : "Unverifiable";
                    const validationTitle = job.validationStatus === "Static sample" ? "Illustrative example, not a verified vacancy." : job.validationStatus.startsWith("Expired")
                      ? "The opened posting has expired or is closed."
                      : job.validationStatus.startsWith("Inaccessible")
                        ? "The original posting could not be opened under the source's terms."
                        : "The original posting could not be verified; it is excluded from demand.";
                    const domain = hostnameOf(job.originalUrl);

                    return (
                      <article
                        key={job.id}
                        className="rounded-[12px] p-5 border transition-colors"
                        style={{
                          backgroundColor: isSelected ? "var(--color-ember-50)" : "var(--color-paper)",
                          borderColor: isSelected ? "var(--color-ember)" : "var(--color-mist)",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectJobId(job.id)}
                          className="w-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 rounded-[6px]"
                          style={{ outlineColor: "var(--color-ember)" }}
                        >
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-lg font-semibold" style={{ color: "var(--color-ink)", letterSpacing: "-0.01em" }}>
                                  {job.title}
                                </h2>
                                {job.matchScore >= 75 && !curriculumOnly && (
                                  <StatusBadge tone="positive">Strong match</StatusBadge>
                                )}
                                {job.postedAgo && job.postedAgo.includes("h") && (
                                  <StatusBadge tone="brand">Early applicant</StatusBadge>
                                )}
                                {reassessSummary?.newPostings.some(
                                  (np) => np.id === job.id || (np.url && np.url === job.originalUrl),
                                ) && (
                                  <StatusBadge tone="brand">New</StatusBadge>
                                )}
                                {isUnverifiable ? (
                                  <StatusBadge
                                    tone="danger"
                                    title={validationTitle}
                                  >
                                    {validationLabel}
                                  </StatusBadge>
                                ) : job.fromSavedRun ? (
                                  <StatusBadge
                                    tone="warning"
                                    title={
                                      market.byFixture
                                        ? "Static sample fixture (offline demo) — not a current or live-verified listing."
                                        : "From a saved search run — not rechecked during this session."
                                    }
                                  >
                                    {market.byFixture ? "Static sample" : "Saved run"}
                                  </StatusBadge>
                                ) : (
                                  <StatusBadge
                                    tone="positive"
                                    title="Link checked and confirmed active."
                                  >
                                    Verified active
                                  </StatusBadge>
                                )}
                              </div>

                              <p className="text-xs font-medium tabular-nums" style={{ color: "var(--color-ink)" }}>
                                {job.company}{" "}
                                <span className="font-normal" style={{ color: "var(--color-graphite)" }}>
                                  · {job.location || "Location not listed"}
                                  {job.workMode ? ` (${job.workMode})` : ""}
                                  {job.employmentType ? ` · ${job.employmentType}` : ""}
                                </span>
                              </p>
                              {job.salaryRange && (
                                <p className="text-xs font-semibold tabular-nums" style={{ color: "var(--color-positive)" }}>
                                  {job.salaryRange}
                                </p>
                              )}
                              {job.highlights && job.highlights.length > 0 && (
                                <ul className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 text-[11px]" style={{ color: "var(--color-graphite)" }}>
                                  {job.highlights.slice(0, 3).map((item) => (
                                    <li key={item} className="inline-flex items-center gap-1">
                                      <span style={{ color: "var(--color-positive)" }}>•</span>
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {!job.highlights?.length && job.experienceNote && (
                                <p className="text-xs" style={{ color: "var(--color-pewter)" }}>
                                  {job.experienceNote}
                                </p>
                              )}
                              {job.description && (
                                <p className="text-xs line-clamp-2 pt-0.5" style={{ color: "var(--color-graphite)" }}>
                                  {job.description}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-col items-end gap-2.5 shrink-0">
                              <CompanyLogo
                                company={job.company}
                                logoUrl={job.companyLogoUrl}
                                accentBg={job.companyProfile?.accentBg}
                                accentText={job.companyProfile?.accentText}
                              />
                              <div className="text-right">
                                <div
                                  className={`font-semibold tabular-nums leading-none transition-all ${
                                    isSelected ? "text-3xl" : "text-2xl"
                                  }`}
                                  style={{ color: "var(--color-positive)" }}
                                >
                                  {job.matchScore}%
                                </div>
                                <div
                                  className="text-[11px] mt-1"
                                  style={{ color: "var(--color-graphite)" }}
                                  title={
                                    curriculumOnly
                                      ? "Curriculum-to-requirement coverage based on uploaded course titles, not personal mastery."
                                      : "Profile-to-requirement match, not hiring probability."
                                  }
                                >
                                  {curriculumOnly ? "curriculum coverage" : "profile match"}
                                </div>
                              </div>
                            </div>
                          </div>
                        </button>

                        {/* Requirement Breakdown & Original Link */}
                        <div
                          className="mt-4 pt-3.5 border-t space-y-3"
                          style={{ borderColor: "var(--color-fog)" }}
                        >
                          <div className="flex flex-wrap gap-1.5 text-[11px]">
                            {job.missingSkills.map((s) => (
                              <StatusBadge key={`x-${s}`} tone="danger">
                                {curriculumOnly ? `Not in curriculum: ${s}` : `Missing: ${s}`}
                              </StatusBadge>
                            ))}
                            {job.unconfirmedSkills.map((s) => (
                              <StatusBadge
                                key={`u-${s}`}
                                tone="warning"
                                title={
                                  curriculumOnly
                                    ? "Appears in a later academic year or unclear from course titles alone."
                                    : "Listed on your CV but not yet backed by a project or confirmed skill."
                                }
                              >
                                {curriculumOnly ? `Scheduled later: ${s}` : `Needs proof: ${s}`}
                              </StatusBadge>
                            ))}
                            {job.matchedSkills.map((s) => (
                              <StatusBadge key={`m-${s}`} tone="positive">
                                {curriculumOnly ? `Covered by courses: ${s}` : `Matched: ${s}`}
                              </StatusBadge>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-2">
                              {job.originalUrl ? <a
                                href={job.originalUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="btn-glass-emerald inline-flex items-center gap-1.5 font-semibold px-3.5 py-1.5 rounded-[12px]"
                              >
                                <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                                  <path
                                    d="M5 3H3.5A1.5 1.5 0 0 0 2 4.5v6A1.5 1.5 0 0 0 3.5 12h6A1.5 1.5 0 0 0 11 10.5V9M8 2h4v4M12 2 6.5 7.5"
                                    stroke="currentColor"
                                    strokeWidth="1.4"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                                View posting on {domain}
                              </a> : <span style={{ color: "var(--color-pewter)" }}>{job.postedAgo ?? job.dateFound} · Sample posting</span>}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={bookmarkBusy} onClick={() => void toggleSaveJob(job.id)}
                                aria-pressed={savedIds.includes(job.id)}
                                aria-label={savedIds.includes(job.id) ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`}
                                title={savedIds.includes(job.id) ? "Saved" : "Save job"}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-[10px] border cursor-pointer"
                                style={{
                                  backgroundColor: savedIds.includes(job.id) ? "var(--color-ember-50)" : "var(--color-paper)",
                                  borderColor: savedIds.includes(job.id) ? "var(--color-ember-200)" : "var(--color-mist)",
                                  color: savedIds.includes(job.id) ? "var(--color-ember)" : "var(--color-graphite)",
                                }}
                              >
                                <svg width="14" height="14" viewBox="0 0 16 16" fill={savedIds.includes(job.id) ? "currentColor" : "none"} aria-hidden="true">
                                  <path
                                    d="M4 2.5h8a1 1 0 0 1 1 1v10l-5-3-5 3v-10a1 1 0 0 1 1-1Z"
                                    stroke="currentColor"
                                    strokeWidth="1.4"
                                    strokeLinejoin="round"
                                  />
                                </svg>
                              </button>
                              <button
                                type="button"
                                onClick={() => hideJob(job.id)}
                                aria-label={`Hide ${job.title}`}
                                title="Hide job"
                                className="inline-flex items-center justify-center w-8 h-8 rounded-[10px] border cursor-pointer"
                                style={{
                                  backgroundColor: "var(--color-paper)",
                                  borderColor: "var(--color-mist)",
                                  color: "var(--color-pewter)",
                                }}
                              >
                                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                                  <path
                                    d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5"
                                    stroke="currentColor"
                                    strokeWidth="1.5"
                                    strokeLinecap="round"
                                  />
                                </svg>
                              </button>
                              <span
                                className="font-semibold hidden sm:inline pl-1"
                                style={{
                                  color: isSelected ? "var(--color-ember-deep)" : "var(--color-pewter)",
                                }}
                              >
                                {curriculumOnly
                                  ? "Based on course titles"
                                  : isSelected
                                    ? "Selected target"
                                    : "Click to select"}
                              </span>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right 5 cols: Company Profile + Market Snapshot + Evidence Validator */}
            <aside className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
              {/* Company Profile Card (Jobstreet-inspired) */}
              <div
                className="rounded-[12px] p-5 sm:p-6 border space-y-4"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <div className="flex items-start gap-3.5">
                  <CompanyLogo
                    company={selectedJob.company}
                    logoUrl={selectedJob.companyLogoUrl}
                    accentBg={selectedJob.companyProfile?.accentBg}
                    accentText={selectedJob.companyProfile?.accentText}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                      Company Profile
                    </p>
                    <h3 className="text-base font-semibold truncate" style={{ color: "var(--color-ink)" }}>
                      {selectedJob.company}
                    </h3>
                    <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                      {selectedJob.companyProfile?.tagline ?? `${selectedJob.location || "Remote / Global"} · ${selectedJob.source}`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {selectedJob.companyProfile?.industry && (
                    <span className="rounded-full border px-2.5 py-0.5 font-medium" style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)", color: "var(--color-ink)" }}>
                      {selectedJob.companyProfile.industry}
                    </span>
                  )}
                  {selectedJob.companyProfile?.size && (
                    <span className="rounded-full border px-2.5 py-0.5" style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)", color: "var(--color-graphite)" }}>
                      {selectedJob.companyProfile.size}
                    </span>
                  )}
                  {selectedJob.companyProfile?.headquarters && (
                    <span className="rounded-full border px-2.5 py-0.5" style={{ backgroundColor: "var(--color-fog)", borderColor: "var(--color-mist)", color: "var(--color-graphite)" }}>
                      {selectedJob.companyProfile.headquarters}
                    </span>
                  )}
                </div>

                <p className="text-xs leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                  {selectedJob.companyProfile?.about ??
                    selectedJob.description ??
                    `Role sourced via ${selectedJob.source}. Company details are derived from the job posting metadata.`}
                </p>

                {selectedJob.companyProfile?.highlights && selectedJob.companyProfile.highlights.length > 0 && (
                  <div className="pt-2 border-t space-y-1.5" style={{ borderColor: "var(--color-mist)" }}>
                    <p className="text-[11px] font-semibold" style={{ color: "var(--color-ink)" }}>
                      Highlights &amp; Culture
                    </p>
                    <ul className="space-y-1 text-xs" style={{ color: "var(--color-graphite)" }}>
                      {selectedJob.companyProfile.highlights.map((h) => (
                        <li key={h} className="flex items-center gap-2">
                          <span style={{ color: "var(--color-positive)" }}>✓</span>
                          <span>{h}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Market Snapshot */}
              <div
                className="rounded-[12px] p-5 sm:p-6 border space-y-5"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className="text-[11px] font-semibold uppercase tracking-[0.08em]"
                      style={{ color: "var(--color-ember)" }}
                    >
                      Market snapshot
                    </p>
                    <span
                      className="text-[11px] font-semibold px-2 py-0.5 rounded-[6px] tabular-nums cursor-help"
                      title={`Below ${LOW_SAMPLE_THRESHOLD} listings is treated as low confidence.`}
                      style={{ backgroundColor: "var(--color-fog)", color: "var(--color-graphite)" }}
                    >
                      N = {market.totalListings}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold" style={{ color: "var(--color-ink)" }}>
                    {market.roleLabel}
                  </h2>
                  <p className="text-xs tabular-nums" style={{ color: "var(--color-graphite)" }}>
                    <strong style={{ color: "var(--color-ink)" }}>N = {market.totalListings} valid postings</strong>{" "}
                    · {market.source}
                    {market.scope ? ` · ${market.scope}` : ""}
                    {market.period ? ` · ${market.period}` : ""}
                  </p>
                  <p className="text-[11px]" style={{ color: "var(--color-pewter)" }}>
                    Based on the postings found in this search (not a market-wide dataset).
                  </p>
                </div>

                {market.totalListings === 0 || market.stats.length === 0 ? (
                  <div
                    className="rounded-[12px] px-3.5 py-2.5 text-xs border"
                    style={{
                      backgroundColor: "var(--color-fog)",
                      borderColor: "var(--color-mist)",
                      color: "var(--color-graphite)",
                    }}
                  >
                    Demand statistics omitted: no valid active postings were fetched in this search.
                  </div>
                ) : (
                  <>
                {isLowSample && (
                  <div
                    className="rounded-[12px] px-3.5 py-2.5 text-xs font-medium border"
                    style={{
                      backgroundColor: "var(--color-warning-50)",
                      borderColor: "var(--color-warning-100)",
                      color: "var(--color-warning)",
                    }}
                  >
                    Low sample size (N &lt; {LOW_SAMPLE_THRESHOLD}). Treat percentages with caution.
                  </div>
                )}

                <div className="space-y-3.5">
                  {market.stats.map((stat) => {
                    const tone = toneForMarketStatus(stat.status);
                    return (
                      <div key={stat.skill} className="space-y-1.5">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="font-medium inline-flex items-center gap-1.5" style={{ color: "var(--color-ink)" }}>
                            <span>{stat.skill}</span>
                            {stat.requirementType && (
                              <span
                                className="text-[10px] font-medium px-1.5 py-0.5 rounded-[4px]"
                                style={{ backgroundColor: "var(--color-fog)", color: "var(--color-graphite)" }}
                              >
                                {stat.requirementType}
                              </span>
                            )}
                          </span>
                          <span className="tabular-nums" style={{ color: "var(--color-graphite)" }}>
                            <strong style={{ color: "var(--color-ink)" }}>{stat.demandPct}%</strong>{" "}
                            <span style={{ color: "var(--color-pewter)" }}>
                              ({stat.listingCount}/{market.totalListings})
                            </span>
                          </span>
                        </div>
                        <div
                          className="h-2.5 w-full rounded-full overflow-hidden"
                          style={{ backgroundColor: "var(--color-fog)" }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(stat.demandPct, 4)}%`,
                              backgroundColor: TONE_SOLID[tone],
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                  </>
                )}

                <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-1 border-t" style={{ borderColor: "var(--color-fog)" }}>
                  {MARKET_LEGEND.map((item) => {
                    const style = TONE_STYLE[item.tone];
                    return (
                      <span
                        key={item.label}
                        className="inline-flex items-center gap-1.5 text-[10px] font-medium"
                        style={{ color: "var(--color-graphite)" }}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: style.ink }}
                          aria-hidden="true"
                        />
                        {item.label}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Evidence Validator Panel (F10) */}
              <div
                className="rounded-[12px] p-5 sm:p-6 border space-y-3"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold" style={{ color: "var(--color-ink)" }}>
                    Evidence Validator
                  </h2>
                  <StatusBadge tone={isLowSample ? "warning" : "positive"}>
                    {jobsOverride ? `Confidence: ${validatorConfidence}` : "Illustrative evidence panel"}
                  </StatusBadge>
                </div>

                <ul className="space-y-2 text-xs" style={{ color: "var(--color-graphite)" }}>
                  <li>
                    <strong style={{ color: "var(--color-ink)" }}>Sample check:</strong>{" "}
                    N = {market.totalListings} (threshold: {LOW_SAMPLE_THRESHOLD}+).
                  </li>
                  <li>
                    <strong style={{ color: "var(--color-ink)" }}>Source attribution:</strong>{" "}
                    Every posting includes source, retrieval date, and original URL.
                  </li>
                  <li>
                    <strong style={{ color: "var(--color-ink)" }}>Link check:</strong>{" "}
                    {unverifiableCount > 0
                      ? `${unverifiableCount} expired/unverifiable listing hidden by default.`
                      : "All visible posting links passed the live check."}
                  </li>
                  <li>
                    <strong style={{ color: "var(--color-ink)" }}>Retry rule:</strong>{" "}
                    Failed claims get one retry before they are flagged or removed.
                  </li>
                  <li>
                    <strong style={{ color: "var(--color-ink)" }}>Fairness &amp; PNC:</strong>{" "}
                    Skills-only matching (no protected attributes); postings fetched at request time from permitted sources.
                  </li>
                  {market.validatorWarnings && market.validatorWarnings.length > 0 && (
                    <li className="pt-1 border-t" style={{ borderColor: "var(--color-fog)", color: "var(--color-warning)" }}>
                      {market.validatorWarnings[0]}
                    </li>
                  )}
                </ul>
              </div>
            </aside>
          </div>

          {/* Bottom Action Bar */}
          <div
            className="rounded-[12px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border"
            style={{
              backgroundColor: "var(--color-paper)",
              borderColor: "var(--color-mist)",
            }}
          >
            <div className="space-y-0.5">
              <p className="text-xs font-semibold" style={{ color: "var(--color-ink)" }}>
                {curriculumOnly
                  ? `Curriculum vs Market Insights · ${market.roleLabel || targetRole || "Target Role"}`
                  : `Target: ${selectedJob.title} · ${selectedJob.company}`}
              </p>
              <p className="text-[11px]" style={{ color: "var(--color-graphite)" }}>
                {curriculumOnly
                  ? "Curriculum-only mode stops here. Coverage is estimated from course titles and does not measure personal mastery."
                  : "Best match is selected by default. Pick another card to change it."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateStep(2)}
                className="px-4 py-2.5 text-sm font-medium rounded-[12px] border transition-colors cursor-pointer"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                  color: "var(--color-ink)",
                }}
              >
                Back to Confirmation
              </button>

              {curriculumOnly ? (
                <button
                  type="button"
                  onClick={() => (onAddCv ? onAddCv() : onNavigateStep(1))}
                  className="btn-glass-primary px-6 py-2.5 text-sm font-semibold rounded-[12px] cursor-pointer"
                >
                  Add CV for personal gaps &amp; roadmap
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onAnalyzeGaps?.(selectedJob)}
                  className="btn-glass-primary px-6 py-2.5 text-sm font-semibold rounded-[12px] cursor-pointer"
                >
                  Analyze gaps for this job
                </button>
              )}
            </div>
          </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
