import { useMemo, useState } from "react";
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
  confirmedSkills: SkillItem[];
  selectedJobId: string;
  onSelectJobId: (jobId: string) => void;
  onNavigateStep: (step: 1 | 2 | 3 | 4 | 5) => void;
  onAnalyzeGaps?: (job: JobPostingItem) => void;
  onReassess?: () => void;
  reassessBusy?: boolean;
  reassessSummary?: ReassessSummary | null;
  onConfirmSkill?: (skillName: string) => void;
  onBackHome: () => void;
  sampleNotice?: string | null;
  jobsOverride?: JobPostingItem[];
  marketOverride?: MarketSnapshotMeta;
  emptyResultsMessage?: string;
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

export function RankedJobsPage({
  targetRole,
  confirmedSkills,
  selectedJobId,
  onSelectJobId,
  onNavigateStep,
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
}: RankedJobsPageProps) {
  // Default: hide unverifiable/expired postings per user preference
  const [onlyVerified, setOnlyVerified] = useState(() =>
    Boolean(jobsOverride) && jobsOverride!.some((job) => job.validationStatus === "Verified active"),
  );

  const computedJobs = useMemo(
    () =>
      (jobsOverride ?? INITIAL_RANKED_JOBS)
        .map((job) => (jobsOverride ? job : computeJobMatch(job, confirmedSkills)))
        .sort(
          (a, b) =>
            Number(b.validationStatus === "Verified active") -
              Number(a.validationStatus === "Verified active") ||
            b.matchScore - a.matchScore ||
            dateValue(b.dateFound) - dateValue(a.dateFound) ||
            a.title.localeCompare(b.title),
        ),
    [confirmedSkills, jobsOverride],
  );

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

  if (jobsOverride && jobsOverride.length === 0) {
    return (
      <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-warm-fog)" }}>
        <WorkspaceStepper currentStep={3} onNavigateStep={onNavigateStep} onBackHome={onBackHome} />
        <main className="flex-1 pt-12 pb-10 sm:pt-16 sm:pb-14">
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8 space-y-6">
            <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>Step 03 · Ranked Jobs & Market Snapshot</p>
            <h1 className="text-4xl sm:text-5xl font-semibold" style={{ color: "var(--color-ink)" }}>No matching jobs found</h1>
            <p className="text-sm leading-relaxed" style={{ color: "var(--color-graphite)" }}>{emptyResultsMessage || "The live assessment completed, but the backend returned no verified job postings for this role and location. Try a broader search location or another target role."}</p>
          </div>
        </main>
      </div>
    );
  }

  const visibleJobs = onlyVerified
    ? computedJobs.filter((j) => j.validationStatus === "Verified active")
    : computedJobs;

  const selectedJob =
    visibleJobs.find((j) => j.id === selectedJobId) ?? visibleJobs[0] ?? computedJobs[0];

  const unverifiableCount = computedJobs.filter(
    (j) => j.validationStatus !== "Verified active",
  ).length;

  const market = marketOverride ?? getMarketSnapshot(selectedJob.roleFamily);
  const isLowSample = market.totalListings < LOW_SAMPLE_THRESHOLD;
  const validatorConfidence = market.validatorConfidence ?? (isLowSample ? "Low" : "High");

  return (
    <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-warm-fog)" }}>
      <WorkspaceStepper
        currentStep={3}
        onNavigateStep={onNavigateStep}
        onBackHome={onBackHome}
      />

      <main className="flex-1 pt-12 pb-10 sm:pt-16 sm:pb-14">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 space-y-6">
          {sampleNotice && (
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

          {/* Page Header */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                Step 03 · Ranked Jobs & Market Snapshot
              </p>
              <h1
                className="text-4xl sm:text-5xl font-semibold leading-[1.02]"
                style={{ color: "var(--color-ink)", letterSpacing: "-0.03em" }}
              >
                Ranked Job Postings
              </h1>
              <p className="text-sm leading-relaxed max-w-[68ch]" style={{ color: "var(--color-graphite)" }}>
                Scored against {confirmedSkills.length} reviewed skills
                {targetRole?.trim() ? (
                  <>
                    {" "}
                    for <strong style={{ color: "var(--color-ink)" }}>{targetRole}</strong>
                  </>
                ) : null}
                . Ranked by match score, then most recent posting. Select a card to set the target for gap analysis.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {onReassess && (
                <button
                  type="button"
                  disabled={reassessBusy}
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
                  onChange={(e) => setOnlyVerified(e.target.checked)}
                  className="cursor-pointer"
                  style={{ accentColor: "var(--color-ember)" }}
                />
                <span>Hide unverifiable postings ({unverifiableCount})</span>
              </label>
            </div>
          </div>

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

          {/* Shared evidence gap across multiple postings */}
          {topUnconfirmedCount >= 2 && topUnconfirmedSkill && (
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
                <span className="text-xs font-medium" style={{ color: "var(--color-graphite)" }}>
                  Showing {visibleJobs.length} postings · Best match first
                </span>
                <span className="text-xs" style={{ color: "var(--color-pewter)" }}>
                  Profile-to-requirement match, not hiring probability. Ties break by posting date.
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
                  {visibleJobs.map((job, index) => {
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
                                <span
                                  className="text-[11px] font-semibold px-1.5 py-0.5 rounded-[6px] tabular-nums"
                                  style={{ backgroundColor: "var(--color-fog)", color: "var(--color-graphite)" }}
                                >
                                  #{index + 1}
                                </span>
                                <h2 className="text-lg font-semibold" style={{ color: "var(--color-ink)", letterSpacing: "-0.01em" }}>
                                  {job.title}
                                </h2>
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

                              <p className="text-xs tabular-nums" style={{ color: "var(--color-graphite)" }}>
                                {job.company} · {job.location || "Location not listed"} · {job.source} (found {job.dateFound}
                                {job.postingDate ? `, posted ${job.postingDate}` : ""})
                              </p>
                              {job.experienceNote && (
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

                            <div className="text-right shrink-0">
                              <div
                                className={`font-semibold tabular-nums leading-none transition-all ${
                                  isSelected ? "text-4xl" : "text-2xl"
                                }`}
                                style={{ color: "var(--color-ink)" }}
                              >
                                {job.matchScore}%
                              </div>
                              <div
                                className="text-[11px] mt-1"
                                style={{ color: "var(--color-graphite)" }}
                                title="Profile-to-requirement match, not hiring probability."
                              >
                                profile match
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
                                Missing: {s}
                              </StatusBadge>
                            ))}
                            {job.unconfirmedSkills.map((s) => (
                              <StatusBadge
                                key={`u-${s}`}
                                tone="warning"
                                title="Listed on your CV but not yet backed by a project or confirmed skill."
                              >
                                Needs proof: {s}
                              </StatusBadge>
                            ))}
                            {job.matchedSkills.map((s) => (
                              <StatusBadge key={`m-${s}`} tone="positive">
                                Matched: {s}
                              </StatusBadge>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            {job.originalUrl ? <a
                              href={job.originalUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 font-semibold px-3 py-1.5 rounded-[12px] border transition-colors hover:opacity-80"
                              style={{
                                backgroundColor: "var(--color-paper)",
                                borderColor: "var(--color-mist)",
                                color: "var(--color-ink)",
                              }}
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
                            </a> : <span style={{ color: "var(--color-pewter)" }}>Sample only ? no live posting</span>}
                            <span
                              className="font-semibold"
                              style={{
                                color: isSelected ? "var(--color-ember-deep)" : "var(--color-pewter)",
                              }}
                            >
                              {isSelected ? "Selected target for gaps" : "Click card to set as target"}
                            </span>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right 5 cols: Market Snapshot + Evidence Validator */}
            <aside className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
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
                Target: {selectedJob.title} · {selectedJob.company}
              </p>
              <p className="text-[11px]" style={{ color: "var(--color-graphite)" }}>
                Best match is selected by default. Pick another card to change it.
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

              <button
                type="button"
                onClick={() => onAnalyzeGaps?.(selectedJob)}
                className="px-6 py-2.5 text-sm font-semibold rounded-[12px] transition-opacity hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: "var(--color-action)",
                  color: "var(--color-ink)",
                }}
              >
                Analyze gaps for this job
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
