import { useEffect, useRef, useState } from "react";
import { GAP_ROWS, RANKED_JOBS, ROADMAP_TASKS } from "../data/previewData";

function useRevealOnScroll() {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(true);
      return;
    }

    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShown(true);
          obs.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return { ref, shown };
}

const AUDIT_STEPS = [
  { label: "CV & coursework mapped", detail: "Tagged by real project or course evidence" },
  { label: "Exact gap math", detail: "Match scores from verified postings" },
  { label: "Live-checked links", detail: "Every learning URL tested before display" },
];

export function FeatureShowcaseCards() {
  const [selectedJobIndex, setSelectedJobIndex] = useState(0);
  const [withCurriculum, setWithCurriculum] = useState(true);
  const [auditState, setAuditState] = useState<"verified" | "checking" | "retrying">("verified");
  const [activeStepIdx, setActiveStepIdx] = useState(2);

  const runAuditSimulation = () => {
    if (auditState !== "verified") return;
    setAuditState("checking");
    setActiveStepIdx(0);

    window.setTimeout(() => setActiveStepIdx(1), 240);
    window.setTimeout(() => {
      setActiveStepIdx(2);
      setAuditState("retrying");
    }, 520);
    window.setTimeout(() => {
      setAuditState("verified");
    }, 1250);
  };

  const reveal1 = useRevealOnScroll();
  const reveal2 = useRevealOnScroll();
  const reveal3 = useRevealOnScroll();

  const visibleJobs = RANKED_JOBS.slice(0, 2);
  const visibleGaps = GAP_ROWS.slice(0, 3);

  return (
    <section
      id="how-it-works"
      className="py-16 sm:py-20 border-t border-b"
      style={{
        backgroundColor: "var(--color-fog)",
        borderColor: "var(--color-mist)",
      }}
    >
      <div className="max-w-[1200px] mx-auto px-5 sm:px-8 space-y-12 sm:space-y-16">
        {/* Card 1: Ranked Job Matching */}
        <article
          ref={reveal1.ref}
          className={`rounded-[12px] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center border transition-all duration-500 ${
            reveal1.shown ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
          style={{
            backgroundColor: "var(--color-paper)",
            borderColor: "var(--color-mist)",
          }}
        >
          <div
            className="lg:col-span-6 rounded-[12px] p-5 border"
            style={{
              backgroundColor: "var(--color-fog)",
              borderColor: "var(--color-mist)",
            }}
          >
            <div
              className="flex items-center justify-between gap-2 pb-3 mb-3 border-b text-xs"
              style={{ borderColor: "var(--color-mist)" }}
            >
              <span className="font-semibold uppercase tracking-wider" style={{ color: "var(--color-pewter)" }}>
                Ranked Postings
              </span>
              <span className="tabular-nums font-medium" style={{ color: "var(--color-ink)" }}>
                41 recent listings
              </span>
            </div>

            <div className="space-y-2.5">
              {visibleJobs.map((job, idx) => {
                const isSelected = idx === selectedJobIndex;
                return (
                  <button
                    key={`${job.company}-${job.title}`}
                    type="button"
                    onClick={() => setSelectedJobIndex(idx)}
                    className="w-full text-left rounded-[12px] p-4 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 border"
                    style={{
                      backgroundColor: "var(--color-paper)",
                      borderColor: isSelected ? "var(--color-ember)" : "var(--color-mist)",
                      outlineColor: "var(--color-ember)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                          {job.title}
                        </div>
                        <p className="text-xs truncate" style={{ color: "var(--color-graphite)" }}>
                          {job.company} · {job.location}
                        </p>
                      </div>
                      <div
                        className="text-lg font-semibold tabular-nums shrink-0"
                        style={{ color: isSelected ? "var(--color-ember)" : "var(--color-ink)" }}
                      >
                        {job.matchScore}%
                      </div>
                    </div>

                    {isSelected && (
                      <div className="mt-3 pt-2.5 border-t space-y-2" style={{ borderColor: "var(--color-fog)" }}>
                        <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ backgroundColor: "var(--color-fog)" }}>
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${job.matchScore}%`,
                              backgroundColor: "var(--color-ember)",
                            }}
                          />
                        </div>
                        <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                          {job.matchedCount} · {job.missingSummary}
                        </p>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <p className="mt-3 text-xs" style={{ color: "var(--color-pewter)" }}>
              Skill overlap score, not hiring probability.
            </p>
          </div>

          <div className="lg:col-span-6 space-y-3">
            <h2
              className="text-2xl sm:text-4xl font-semibold leading-[1.15]"
              style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}
            >
              Rank real jobs against your skills
            </h2>
            <p className="text-base leading-relaxed max-w-[46ch]" style={{ color: "var(--color-graphite)" }}>
              See which entry-level postings fit your confirmed profile and exactly which skills
              are missing.
            </p>
          </div>
        </article>

        {/* Card 2: Curriculum-to-Industry Gap Analysis */}
        <article
          ref={reveal2.ref}
          className={`rounded-[12px] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center border transition-all duration-500 ${
            reveal2.shown ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
          style={{
            backgroundColor: "var(--color-paper)",
            borderColor: "var(--color-mist)",
          }}
        >
          <div className="lg:col-span-6 space-y-3 order-2 lg:order-1">
            <h2
              className="text-2xl sm:text-4xl font-semibold leading-[1.15]"
              style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}
            >
              Separate future coursework from real gaps
            </h2>
            <p className="text-base leading-relaxed max-w-[46ch]" style={{ color: "var(--color-graphite)" }}>
              Add your university curriculum to separate skills taught in later semesters from what
              you need to learn on your own.
            </p>
          </div>

          <div
            className="lg:col-span-6 rounded-[12px] p-5 border order-1 lg:order-2"
            style={{
              backgroundColor: "var(--color-fog)",
              borderColor: "var(--color-mist)",
            }}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b"
              style={{ borderColor: "var(--color-mist)" }}
            >
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--color-pewter)" }}>
                Gap Analyzer
              </span>
              <div
                className="inline-flex rounded-[12px] p-1 text-xs font-medium border"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setWithCurriculum(false)}
                  className="px-3 py-1 rounded-[6px] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: !withCurriculum ? "var(--color-ember)" : "transparent",
                    color: !withCurriculum ? "var(--color-paper)" : "var(--color-graphite)",
                  }}
                >
                  CV Only
                </button>
                <button
                  type="button"
                  onClick={() => setWithCurriculum(true)}
                  className="px-3 py-1 rounded-[6px] transition-colors cursor-pointer"
                  style={{
                    backgroundColor: withCurriculum ? "var(--color-ember)" : "transparent",
                    color: withCurriculum ? "var(--color-paper)" : "var(--color-graphite)",
                  }}
                >
                  CV + Curriculum
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              {visibleGaps.map((row) => {
                const isGap = row.coverage === "Not found in the provided curriculum";
                return (
                  <div
                    key={row.skill}
                    className="rounded-[12px] p-3.5 space-y-1 border"
                    style={{
                      backgroundColor: "var(--color-paper)",
                      borderColor: "var(--color-mist)",
                    }}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                        {row.skill}
                      </span>
                      {withCurriculum ? (
                        <span
                          className="text-xs font-medium px-2 py-0.5 rounded-[6px]"
                          style={{
                            backgroundColor: isGap ? "rgba(255, 89, 0, 0.1)" : "var(--color-fog)",
                            color: isGap ? "var(--color-ember)" : "var(--color-ink)",
                          }}
                        >
                          {row.coverage}
                        </span>
                      ) : (
                        <span
                          className="text-xs font-medium px-2 py-0.5 rounded-[6px]"
                          style={{
                            backgroundColor: row.priority === "High" ? "rgba(255, 89, 0, 0.1)" : "var(--color-fog)",
                            color: row.priority === "High" ? "var(--color-ember)" : "var(--color-graphite)",
                          }}
                        >
                          {row.priority} priority
                        </span>
                      )}
                    </div>
                    <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                      {withCurriculum ? row.courseNote : `${row.current} → ${row.target}`}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </article>

        {/* Card 3: Verified Roadmap & Live Checks */}
        <article
          ref={reveal3.ref}
          className={`rounded-[12px] p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center border transition-all duration-500 ${
            reveal3.shown ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"
          }`}
          style={{
            backgroundColor: "var(--color-paper)",
            borderColor: "var(--color-mist)",
          }}
        >
          <div
            className="lg:col-span-6 rounded-[12px] p-5 border"
            style={{
              backgroundColor: "var(--color-fog)",
              borderColor: "var(--color-mist)",
            }}
          >
            <div
              className="flex items-center justify-between gap-2 pb-3 mb-3 border-b"
              style={{ borderColor: "var(--color-mist)" }}
            >
              <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--color-pewter)" }}>
                Evidence Check
              </span>
              <button
                type="button"
                onClick={runAuditSimulation}
                className="text-xs font-semibold px-3 py-1.5 rounded-[12px] transition-opacity hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: "var(--color-ember)",
                  color: "var(--color-paper)",
                }}
              >
                {auditState === "verified" ? "Run Check" : "Auditing..."}
              </button>
            </div>

            <div className="space-y-2">
              {AUDIT_STEPS.map((step, idx) => {
                const isActive = idx === activeStepIdx;
                return (
                  <div
                    key={step.label}
                    className="rounded-[12px] px-3.5 py-2.5 flex items-start gap-3 transition-colors border"
                    style={{
                      backgroundColor: "var(--color-paper)",
                      borderColor: isActive ? "var(--color-ember)" : "var(--color-mist)",
                    }}
                  >
                    <span
                      className="text-xs font-semibold tabular-nums mt-0.5 shrink-0"
                      style={{ color: isActive ? "var(--color-ember)" : "var(--color-pewter)" }}
                    >
                      0{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold" style={{ color: "var(--color-ink)" }}>
                        {step.label}
                      </div>
                      <p className="text-xs leading-snug" style={{ color: "var(--color-graphite)" }}>
                        {step.detail}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              className="mt-3 rounded-[12px] p-3 space-y-1 border"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: auditState === "retrying" ? "var(--color-ember)" : "var(--color-mist)",
              }}
            >
              <div
                className="text-xs font-semibold"
                style={{
                  color: auditState === "retrying" ? "var(--color-ember)" : "var(--color-ink)",
                }}
              >
                {auditState === "retrying"
                  ? "Dead link caught → Retrying once"
                  : auditState === "checking"
                    ? "Verifying sources and links..."
                    : "High Confidence · All links verified"}
              </div>
              <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                {ROADMAP_TASKS[1].links[0].title} (Free · Official Docs)
              </p>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-3">
            <h2
              className="text-2xl sm:text-4xl font-semibold leading-[1.15]"
              style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}
            >
              Zero guesswork. Verified links only.
            </h2>
            <p className="text-base leading-relaxed max-w-[46ch]" style={{ color: "var(--color-graphite)" }}>
              Every demand stat cites real postings, and every learning link is tested live before
              it reaches your roadmap.
            </p>
          </div>
        </article>
      </div>
    </section>
  );
}
