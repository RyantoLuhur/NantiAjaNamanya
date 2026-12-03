import { useState, type KeyboardEvent } from "react";
import {
  CURRICULUM_COURSES,
  GAP_ROWS,
  PREVIEW_TABS,
  PROFILE_SKILLS,
  RANKED_JOBS,
  ROADMAP_TASKS,
  type CoverageStatus,
  type PreviewTabId,
} from "../data/previewData";

const COVERAGE_STYLE: Record<CoverageStatus, { bg: string; ink: string }> = {
  Covered: { bg: "var(--status-covered-bg)", ink: "var(--status-covered-ink)" },
  "Scheduled for a later year": {
    bg: "var(--status-later-bg)",
    ink: "var(--status-later-ink)",
  },
  "Not found in the provided curriculum": {
    bg: "var(--status-missing-bg)",
    ink: "var(--status-missing-ink)",
  },
  Unclear: { bg: "var(--status-unclear-bg)", ink: "var(--status-unclear-ink)" },
};

export function EvidenceLedgerPreview() {
  const [activeTab, setActiveTab] = useState<PreviewTabId>("gaps");

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const next = PREVIEW_TABS[(index + 1) % PREVIEW_TABS.length];
      setActiveTab(next.id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const prev = PREVIEW_TABS[(index - 1 + PREVIEW_TABS.length) % PREVIEW_TABS.length];
      setActiveTab(prev.id);
    }
  };

  return (
    <div
      className="rounded-xl border overflow-hidden"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-hairline)",
      }}
    >
      {/* Ledger Header Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b"
        style={{
          backgroundColor: "var(--bg-subtle)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="flex items-center gap-2 text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
          <span
            className="inline-block h-2 w-2 rounded-full"
            style={{ backgroundColor: "var(--accent-primary)" }}
            aria-hidden="true"
          />
          <span>Evidence Ledger</span>
          <span style={{ color: "var(--ink-muted)" }}>/</span>
          <span className="tabular-nums" style={{ color: "var(--ink-primary)" }}>
            Persona: Year 3 AI Student
          </span>
        </div>
        <span
          className="text-[11px] font-medium px-2 py-0.5 rounded tabular-nums"
          style={{
            backgroundColor: "var(--status-covered-bg)",
            color: "var(--status-covered-ink)",
          }}
        >
          Validator: High Confidence
        </span>
      </div>

      {/* Interactive Step Tabs */}
      <div
        role="tablist"
        aria-label="CareerRadar workflow stages"
        className="grid grid-cols-2 sm:grid-cols-4 border-b"
        style={{ borderColor: "var(--border-hairline)" }}
      >
        {PREVIEW_TABS.map((tab, idx) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              type="button"
              id={`tab-${tab.id}`}
              aria-selected={isSelected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className="flex items-center gap-1.5 px-3 py-2.5 text-left text-xs font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
              style={{
                backgroundColor: isSelected ? "var(--bg-surface)" : "var(--bg-canvas)",
                color: isSelected ? "var(--accent-ink)" : "var(--ink-secondary)",
                borderBottom: isSelected ? "2px solid var(--accent-primary)" : "2px solid transparent",
                outlineColor: "var(--accent-primary)",
              }}
            >
              <span className="tabular-nums text-[11px]" style={{ color: "var(--ink-muted)" }}>
                {tab.step}
              </span>
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
        className="p-4 sm:p-5 min-h-[340px]"
      >
        {activeTab === "profile" && (
          <div key="profile" className="animate-panel-in space-y-5">
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
                  Confirmed CV Skills
                </h3>
                <span className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                  Editable before analysis
                </span>
              </div>
              <div className="divide-y border-t border-b" style={{ borderColor: "var(--border-hairline)" }}>
                {PROFILE_SKILLS.map((row) => (
                  <div
                    key={row.skill}
                    className="grid grid-cols-12 items-center py-2 text-xs gap-2"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <span className="col-span-4 font-medium" style={{ color: "var(--ink-primary)" }}>
                      {row.skill}
                    </span>
                    <span className="col-span-3" style={{ color: "var(--ink-secondary)" }}>
                      {row.level}
                    </span>
                    <span className="col-span-3 text-[11px]" style={{ color: "var(--ink-muted)" }}>
                      {row.evidenceType}
                    </span>
                    <span
                      className="col-span-2 text-right text-[11px] font-medium"
                      style={{
                        color:
                          row.confidence === "Low"
                            ? "var(--status-later-ink)"
                            : "var(--status-covered-ink)",
                      }}
                    >
                      {row.confidence}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
                  Curriculum Table (Optional PDF)
                </h3>
                <span className="text-[11px] tabular-nums" style={{ color: "var(--ink-muted)" }}>
                  Status: Studying (Year 3)
                </span>
              </div>
              <div className="divide-y border-t border-b" style={{ borderColor: "var(--border-hairline)" }}>
                {CURRICULUM_COURSES.map((course) => (
                  <div
                    key={course.code}
                    className="grid grid-cols-12 items-center py-2 text-xs gap-2"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <span className="col-span-2 font-medium tabular-nums" style={{ color: "var(--accent-ink)" }}>
                      {course.code}
                    </span>
                    <span className="col-span-4 font-medium truncate" style={{ color: "var(--ink-primary)" }}>
                      {course.title}
                    </span>
                    <span className="col-span-3 text-[11px] tabular-nums" style={{ color: "var(--ink-muted)" }}>
                      {course.term}
                    </span>
                    <span className="col-span-3 text-[11px] truncate" style={{ color: "var(--ink-secondary)" }}>
                      {course.mappedTo}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === "jobs" && (
          <div key="jobs" className="animate-panel-in space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
                Ranked Postings (Deterministic Score)
              </h3>
              <span className="text-[11px]" style={{ color: "var(--ink-secondary)" }}>
                Profile-to-requirement match, not hiring probability.
              </span>
            </div>

            <div className="divide-y border-t border-b" style={{ borderColor: "var(--border-hairline)" }}>
              {RANKED_JOBS.map((job) => (
                <div
                  key={`${job.company}-${job.title}`}
                  className="py-3 flex items-start justify-between gap-4"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold" style={{ color: "var(--ink-primary)" }}>
                        {job.title}
                      </span>
                      <span
                        className="text-[11px] px-1.5 py-0.5 rounded font-medium"
                        style={{
                          backgroundColor:
                            job.status === "Verified active"
                              ? "var(--status-covered-bg)"
                              : "var(--bg-subtle)",
                          color:
                            job.status === "Verified active"
                              ? "var(--status-covered-ink)"
                              : "var(--ink-secondary)",
                        }}
                      >
                        {job.status}
                      </span>
                    </div>
                    <div className="text-xs tabular-nums" style={{ color: "var(--ink-secondary)" }}>
                      {job.company} · {job.location} · {job.source} ({job.dateFound})
                    </div>
                    <div className="text-xs" style={{ color: "var(--ink-muted)" }}>
                      {job.matchedCount} · {job.missingSummary}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-semibold tabular-nums" style={{ color: "var(--accent-ink)" }}>
                      {job.matchScore}%
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--ink-muted)" }}>
                      Match
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === "gaps" && (
          <div key="gaps" className="animate-panel-in space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
                Target: Junior AI / ML Engineer (Axiata Digital Labs)
              </h3>
              <span className="text-[11px] tabular-nums" style={{ color: "var(--ink-muted)" }}>
                N = 41 listings, dataset snapshot, Nov 2026
              </span>
            </div>

            <div className="divide-y border-t border-b" style={{ borderColor: "var(--border-hairline)" }}>
              {GAP_ROWS.map((row) => {
                const badge = COVERAGE_STYLE[row.coverage];
                return (
                  <div
                    key={row.skill}
                    className="py-2.5 space-y-1.5"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold" style={{ color: "var(--ink-primary)" }}>
                          {row.skill}
                        </span>
                        <span
                          className="text-[11px] font-medium px-1.5 py-0.5 rounded"
                          style={{
                            backgroundColor: "var(--bg-subtle)",
                            color: "var(--ink-secondary)",
                          }}
                        >
                          {row.priority} priority
                        </span>
                      </div>
                      <span
                        className="text-[11px] font-medium px-2 py-0.5 rounded"
                        style={{ backgroundColor: badge.bg, color: badge.ink }}
                      >
                        {row.coverage}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span style={{ color: "var(--ink-secondary)" }}>
                        Current: {row.current} to {row.target} · {row.courseNote}
                      </span>
                      <span className="tabular-nums" style={{ color: "var(--ink-muted)" }}>
                        {row.demandCitation}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === "roadmap" && (
          <div key="roadmap" className="animate-panel-in space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--ink-muted)" }}>
                Actionable Roadmap & Checked Links
              </h3>
              <span className="text-[11px]" style={{ color: "var(--ink-secondary)" }}>
                All URLs verified by check_link()
              </span>
            </div>

            <div className="divide-y border-t border-b" style={{ borderColor: "var(--border-hairline)" }}>
              {ROADMAP_TASKS.map((task) => (
                <div
                  key={task.phase}
                  className="py-3 space-y-2"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold tabular-nums" style={{ color: "var(--accent-ink)" }}>
                        {task.phase} ({task.duration})
                      </span>
                      <span className="font-semibold" style={{ color: "var(--ink-primary)" }}>
                        {task.title}
                      </span>
                    </div>
                    <span
                      className="text-[11px] font-medium px-2 py-0.5 rounded"
                      style={{
                        backgroundColor:
                          task.status === "Completed (evidence linked)"
                            ? "var(--status-covered-bg)"
                            : "var(--accent-tint)",
                        color:
                          task.status === "Completed (evidence linked)"
                            ? "var(--status-covered-ink)"
                            : "var(--accent-ink)",
                      }}
                    >
                      {task.status}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                    {task.advice}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {task.links.map((link) => (
                      <span
                        key={link.title}
                        className="inline-flex items-center gap-1.5 text-[11px] px-2 py-1 rounded border"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--border-hairline)",
                          color: "var(--ink-primary)",
                        }}
                      >
                        <span className="font-medium">{link.title}</span>
                        <span className="tabular-nums" style={{ color: "var(--ink-muted)" }}>
                          ({link.meta})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Ledger Footer Audit Line */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t text-[11px] tabular-nums"
        style={{
          backgroundColor: "var(--bg-subtle)",
          borderColor: "var(--border-hairline)",
          color: "var(--ink-muted)",
        }}
      >
        <span>Source: Permitted Malaysia Tech Snapshot (N = 41) + Live Search</span>
        <span>0 unverified URLs · 100% evidence-linked</span>
      </div>
    </div>
  );
}
