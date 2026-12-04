import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api, streamSse } from "../api/client";
import { ExploreHeader } from "../components/ExploreHeader";
import type {
  ExploreInputPayload,
  ExploreProfileResponse,
  ExploreClarificationResponse,
  ExploreRunStart,
  DimensionResult,
  Fact,
  PayBand,
} from "../types/assessment";

interface ExplorePageProps {
  onBackHome: () => void;
  onViewProfile?: (profile: ExploreProfileResponse) => void;
  onFindPostings?: (profile: ExploreProfileResponse) => void;
  onCompareProfile?: (profile: ExploreProfileResponse) => void;
  demo?: boolean;
}

type PageState = "input" | "clarify" | "progress" | "result" | "error";

interface DimensionProgress {
  id: string;
  status: "waiting" | "searching" | "extracting" | "validating" | "done" | "not_found" | "error";
  message?: string;
}

const CITE_RE = /\[ *(D?)\s*(\d+) *\]/g;

const CONFIDENCE_LABEL: Record<string, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

const CONFIDENCE_COLOR: Record<string, string> = {
  high: "var(--color-positive)",
  medium: "var(--color-warning)",
  low: "var(--color-danger)",
};

const CONFIDENCE_EXPLANATION: Record<string, string> = {
  high: "Sources consistently agree and the data is recent.",
  medium: "Sources partly agree, or some data is older. Treat as a guide.",
  low: "Sources disagree or data is thin. Verify before relying on it.",
};

const DIMENSION_CONFIG: Record<string, { label: string; icon: React.ReactNode }> = {
  D1: {
    label: "Role and specialisations",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
  D2: {
    label: "Entry route",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 3v4l2 2" />
        <path d="M10 17l-5-5" />
        <path d="M9 9l6 6" />
        <path d="M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9" />
      </svg>
    ),
  },
  D3: {
    label: "Skills in demand",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M5 5l14 14" />
        <path d="M19 5l-5 10" />
      </svg>
    ),
  },
  D4: {
    label: "Pay and compensation",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <line x1="12" y1="1" x2="12" y2="23" />
        <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
      </svg>
    ),
  },
  D5: {
    label: "Market outlook",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14.5 10 18 14l3.5-4" />
        <path d="M9 20v-6" />
        <path d="M13 20v-9.5" />
        <path d="M5 16h5" />
        <path d="M11 16h5" />
      </svg>
    ),
  },
};

export function ExplorePage({
  onBackHome,
  onViewProfile,
  onFindPostings,
  onCompareProfile,
  demo = false,
}: ExplorePageProps) {
  const [isDemoMode, setIsDemoMode] = useState(demo);
  const [pageState, setPageState] = useState<PageState>(demo ? "result" : "input");
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("Worldwide");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [clarifyOptions, setClarifyOptions] = useState<Array<{ label: string; specialization: string }>>([]);
  const [selectedSpecialization, setSelectedSpecialization] = useState("");

  const [dimensionProgress, setDimensionProgress] = useState<Record<string, DimensionProgress>>({
    D1: { id: "D1", status: "waiting" },
    D2: { id: "D2", status: "waiting" },
    D3: { id: "D3", status: "waiting" },
    D4: { id: "D4", status: "waiting" },
    D5: { id: "D5", status: "waiting" },
  });

  const [profile, setProfile] = useState<ExploreProfileResponse | null>(null);
  const [activeSource, setActiveSource] = useState<{ dimId: string; factIndex: number } | null>(null);
  const [demoProfile, setDemoProfile] = useState<ExploreProfileResponse | null>(demo ? DEMO_PROFILE : null);

  const activeProfile = isDemoMode ? demoProfile : profile;

  const scope = useMemo(() => {
    if (!activeProfile) return null;
    const geos = new Set<string>();
    for (const dim of activeProfile.dimensions) {
      for (const fact of dim.facts) {
        if (fact.geography && fact.geography.toLowerCase() !== "worldwide") geos.add(fact.geography);
      }
    }
    const arr = Array.from(geos);
    if (!arr.length) return null;
    return arr.slice(0, 2).join(", ") + (arr.length > 2 ? ` +${arr.length - 2}` : "");
  }, [activeProfile]);

  useEffect(() => {
    if (demo) {
      setIsDemoMode(true);
      setDemoProfile(DEMO_PROFILE);
      setPageState("result");
    }
  }, [demo]);

  const openDemoProfile = useCallback(() => {
    setError("");
    setActiveSource(null);
    setIsDemoMode(true);
    setDemoProfile(DEMO_PROFILE);
    setPageState("result");
  }, []);

  const resetToInput = useCallback(() => {
    setError("");
    setActiveSource(null);
    setIsDemoMode(false);
    setProfile(null);
    setPageState("input");
  }, []);

  const handleSearchSubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!query.trim() || !location.trim()) return;

      setBusy(true);
      setError("");
      try {
        const payload: ExploreInputPayload = {
          query: query.trim(),
          location: location.trim(),
          specialization: selectedSpecialization || undefined,
          mode: "quick",
        };

        const response = await api<ExploreRunStart | ExploreClarificationResponse>("/explore", {
          method: "POST",
          body: JSON.stringify(payload),
        });

        if ("status" in response && response.status === "needs_clarification") {
          setClarifyOptions(response.options);
          setPageState("clarify");
        } else if ("exploreId" in response) {
          setPageState("progress");
          await streamProgress(response.exploreId);
        }
      } catch (reason) {
        setError((reason as Error).message);
        setPageState("error");
      } finally {
        setBusy(false);
      }
    },
    [query, location, selectedSpecialization]
  );

  const streamProgress = async (exploreId: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        stopSse();
        if (err) reject(err);
        else resolve();
      };

      const stopSse = streamSse(
        `/explore/${exploreId}/events`,
        (ev) => {
          try {
            const event = JSON.parse(ev.data) as {
              status?: string;
              id?: string;
              factCount?: number;
              message?: string;
            };

            if (event.status === "dimension_started" && event.id) {
              setDimensionProgress((prev) => ({
                ...prev,
                [event.id!]: { id: event.id!, status: "searching", message: event.message },
              }));
            } else if (event.status === "dimension_progress" && event.id) {
              setDimensionProgress((prev) => ({
                ...prev,
                [event.id!]: { id: event.id!, status: "validating", message: event.message },
              }));
            } else if (event.status === "dimension_done" && event.id) {
              setDimensionProgress((prev) => ({
                ...prev,
                [event.id!]: {
                  id: event.id!,
                  status: event.factCount! > 0 ? "done" : "not_found",
                  message: event.message,
                },
              }));
            } else if (event.status === "done") {
              void loadProfile(exploreId).then(() => finish()).catch(finish);
            } else if (event.status === "error") {
              finish(new Error(event.message || "Explore run failed"));
            }
          } catch {
            // ignore malformed frames
          }
        },
        () => {
          if (!settled) void loadProfile(exploreId).then(() => finish()).catch(finish);
        },
        () => {
          // reconnecting
        }
      );

      window.setTimeout(() => {
        finish(new Error("Explore is taking longer than expected. Please try again."));
      }, 180000);
    });
  };

  const loadProfile = async (exploreId: string): Promise<void> => {
    const result = await api<ExploreProfileResponse>(`/explore/${exploreId}`);
    setProfile(result);
    setPageState("result");
    onViewProfile?.(result);
  };

  /* ---------------------------------------------------------------- input */
  if (pageState === "input") {
    return (
      <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-fog)" }}>
        <ExploreHeader onBackHome={onBackHome} />

        <main className="flex-1 py-10 sm:py-14">
          <div className="max-w-[1060px] mx-auto px-5 sm:px-8 space-y-6">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                Explore · Career Deep Dive
              </p>
              <h1 className="text-3xl sm:text-4xl font-semibold leading-[1.15]" style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}>
                What is it like to be a ...?
              </h1>
              <p className="text-base leading-relaxed max-w-[58ch]" style={{ color: "var(--color-graphite)" }}>
                Type an occupation and discover what the role really involves, what it pays, how to enter it, and what
                skills live postings ask for. All facts are sourced.
              </p>
            </div>

            {error && (
              <div className="rounded-lg px-4 py-3 border text-sm" style={{ backgroundColor: "var(--color-danger-50)", borderColor: "var(--color-danger)", color: "var(--color-ink)" }}>
                {error}
              </div>
            )}

            <form onSubmit={handleSearchSubmit} className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="query" className="text-sm font-medium" style={{ color: "var(--color-ink)" }}>
                  Occupation
                </label>
                <input
                  id="query"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="e.g., Accountant, Nurse, Software Engineer"
                  className="w-full px-4 py-3 rounded-lg border text-sm"
                  style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
                  disabled={busy}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="location" className="text-sm font-medium" style={{ color: "var(--color-ink)" }}>
                  Location
                </label>
                <input
                  id="location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., Singapore, Worldwide"
                  className="w-full px-4 py-3 rounded-lg border text-sm"
                  style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
                  disabled={busy}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={!query.trim() || !location.trim() || busy}
                  className="px-6 py-3 rounded-lg font-medium text-sm transition-colors"
                  style={{
                    backgroundColor: "var(--color-ember)",
                    color: "var(--color-canvas)",
                    opacity: busy || !query.trim() ? 0.5 : 1,
                    cursor: busy || !query.trim() ? "not-allowed" : "pointer",
                  }}
                >
                  {busy ? "Researching..." : "Explore this role"}
                </button>

                <button
                  type="button"
                  onClick={openDemoProfile}
                  disabled={busy}
                  className="px-5 py-3 rounded-lg font-medium text-sm border transition-colors"
                  style={{
                    borderColor: "var(--color-mist)",
                    backgroundColor: "var(--color-surface)",
                    color: "var(--color-ink)",
                    cursor: busy ? "not-allowed" : "pointer",
                  }}
                >
                  View demo: Intellectual Property Lawyer
                </button>
              </div>
            </form>

            <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
              Results come from public web sources. Facts are sourced and may need verification with official bodies. Use the demo button to preview a saved deep dive without calling LLM or search APIs.
            </p>
          </div>
        </main>
      </div>
    );
  }

  /* ---------------------------------------------------------------- clarify */
  if (pageState === "clarify") {
    return (
      <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-fog)" }}>
        <ExploreHeader onBackHome={onBackHome} />

        <main className="flex-1 py-10 sm:py-14">
          <div className="max-w-[1060px] mx-auto px-5 sm:px-8 space-y-6">
            <div className="space-y-1.5">
              <h2 className="text-2xl sm:text-3xl font-semibold" style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}>
                Which <strong>{query}</strong> role interests you?
              </h2>
              <p className="text-base leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                We found several specializations. Pick one to continue.
              </p>
            </div>

            <div className="space-y-3">
              {clarifyOptions.map((option) => (
                <button
                  key={option.specialization}
                  onClick={() => {
                    setSelectedSpecialization(option.specialization);
                    void handleSearchSubmit({ preventDefault: () => {} } as FormEvent);
                  }}
                  className="w-full px-4 py-4 rounded-lg border text-left transition-colors"
                  style={{
                    backgroundColor: "var(--color-paper)",
                    borderColor: "var(--color-mist)",
                    color: "var(--color-ink)",
                  }}
                >
                  <strong>{option.label}</strong>
                </button>
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  /* ---------------------------------------------------------------- progress */
  if (pageState === "progress") {
    return (
      <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-fog)" }}>
        <ExploreHeader onBackHome={onBackHome} />

        <main className="flex-1 py-10 sm:py-14">
          <div className="max-w-[1060px] mx-auto px-5 sm:px-8 space-y-6">
            <div className="space-y-1.5">
              <h2 className="text-2xl sm:text-3xl font-semibold" style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}>
                Researching <strong>{query}</strong>
              </h2>
              <p className="text-sm" style={{ color: "var(--color-graphite)" }}>
                Gathering evidence across 5 dimensions...
              </p>
            </div>

            <div className="space-y-2">
              {["D1", "D2", "D3", "D4", "D5"].map((id) => {
                const dim = dimensionProgress[id];
                const status = dim?.status ?? "waiting";
                return (
                  <div key={id} className="flex items-center gap-3 px-4 py-3 rounded-lg" style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}>
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold" style={{ backgroundColor: status === "done" ? "var(--color-positive-100)" : status === "error" || status === "not_found" ? "var(--color-warning-100)" : "var(--color-mist)", color: "var(--color-ink)" }}>
                      {id}
                    </span>
                    <span className="flex-1" style={{ color: "var(--color-graphite)" }}>
                      {status === "done" ? "Complete" : status === "not_found" ? "No data found" : status === "error" ? "Error" : dim?.message || "Researching..."}
                    </span>
                    {(status === "searching" || status === "extracting" || status === "validating") && (
                      <div className="inline-block w-4 h-4 border-2 border-transparent border-t-current rounded-full animate-spin" style={{ color: "var(--color-ember)" }} />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </main>
      </div>
    );
  }

  /* ---------------------------------------------------------------- error */
  if (pageState === "error") {
    return (
      <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-fog)" }}>
        <ExploreHeader onBackHome={onBackHome} />

        <main className="flex-1 py-10 sm:py-14">
          <div className="max-w-[1060px] mx-auto px-5 sm:px-8 space-y-6">
            <div className="rounded-lg px-6 py-4 border" style={{ backgroundColor: "var(--color-danger-50)", borderColor: "var(--color-danger)" }}>
              <p className="font-medium" style={{ color: "var(--color-ink)" }}>
                Could not complete the research.
              </p>
              <p className="text-sm mt-1" style={{ color: "var(--color-graphite)" }}>
                {error}
              </p>
            </div>

            <button
              onClick={() => {
                setPageState("input");
                setError("");
              }}
              className="px-4 py-2 rounded-lg font-medium text-sm"
              style={{ backgroundColor: "var(--color-ember)", color: "var(--color-canvas)" }}
            >
              Try another occupation
            </button>
          </div>
        </main>
      </div>
    );
  }

  /* ---------------------------------------------------------------- result */
  if (!activeProfile) return null;

  const actionButtons = (
    <>
      <button
        type="button"
        onClick={() => onFindPostings?.(activeProfile)}
        className="flex items-center gap-2 px-5 py-3 rounded-lg font-medium text-sm transition-colors"
        style={{ backgroundColor: "var(--color-ember)", color: "var(--color-canvas)", cursor: "pointer" }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 12h14" />
          <path d="M12 5l7 7-7 7" />
        </svg>
        Find postings for this role
      </button>
      <button
        type="button"
        onClick={() => onCompareProfile?.(activeProfile)}
        className="flex items-center gap-2 px-5 py-3 rounded-lg font-medium text-sm border transition-colors"
        style={{ borderColor: "var(--color-mist)", color: "var(--color-ink)", backgroundColor: "transparent", cursor: "pointer" }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2" />
          <path d="M2 12h20" />
          <path d="M12 2v20" />
        </svg>
        Compare with my profile
      </button>
    </>
  );

  return (
    <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-fog)" }}>
      <ExploreHeader onBackHome={onBackHome} />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-[1100px] mx-auto px-5 sm:px-8 space-y-8">
          {/* Header */}
          <div className="space-y-3 border-b pb-6" style={{ borderColor: "var(--color-mist)" }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-3">
                <h1 className="text-3xl sm:text-4xl font-semibold" style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}>
                  {activeProfile.role}
                </h1>
                {scope && (
                  <span className="text-xs font-medium px-2.5 py-1 rounded border" style={{ borderColor: "var(--color-mist)", color: "var(--color-steel)", backgroundColor: "var(--color-surface)" }}>
                    {scope}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={resetToInput}
                className="text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors"
                style={{ borderColor: "var(--color-mist)", color: "var(--color-ink)", backgroundColor: "var(--color-surface)", cursor: "pointer" }}
              >
                Explore another role
              </button>
            </div>
            <p className="text-sm leading-relaxed max-w-[60ch]" style={{ color: "var(--color-graphite)" }}>
              A sourced deep dive into what {activeProfile.role} involves, how to enter it, what it pays, and which skills
              live postings ask for.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-medium px-2.5 py-1 rounded" style={{ backgroundColor: "var(--color-mist)", color: "var(--color-graphite)" }}>
                {activeProfile.coverage.found} of {activeProfile.coverage.total} dimensions
              </span>
              {isDemoMode && (
                <span className="text-xs font-medium px-2.5 py-1 rounded border" style={{ backgroundColor: "var(--color-surface)", borderColor: "var(--color-ember)", color: "var(--color-ember)" }}>
                  Demo snapshot · No LLM or Tavily calls
                </span>
              )}
              {activeProfile.coverage.missing.length > 0 && (
                <span className="text-xs font-medium px-2.5 py-1 rounded" style={{ backgroundColor: "var(--color-warning-50)", color: "var(--color-warning)" }}>
                  Missing: {activeProfile.coverage.missing.join(", ")}
                </span>
              )}
            </div>
          </div>

          {/* Dimensions */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {activeProfile.dimensions.map((dim) => (
              <DimensionCard
                key={dim.id}
                dimension={dim}
                colSpan={dim.id === "D4" || dim.id === "D5" ? 6 : 12}
                activeFactIndex={activeSource?.dimId === dim.id ? activeSource.factIndex : null}
                setActiveFactIndex={(i) => setActiveSource({ dimId: dim.id, factIndex: i })}
                onRetry={handleSearchSubmit}
              />
            ))}
          </div>

          {/* Bridge actions (desktop) */}
          <div className="flex flex-wrap gap-3 pt-6 border-t hidden sm:flex" style={{ borderColor: "var(--color-mist)" }}>
            {actionButtons}
          </div>
        </div>

        {/* Bridge actions (sticky, mobile) */}
        <div className="fixed bottom-0 left-0 right-0 z-20 border-t sm:hidden" style={{ borderColor: "var(--color-mist)", backgroundColor: "rgba(5,5,6,0.92)" }}>
          <div className="max-w-[1100px] mx-auto px-5 pt-3 pb-4 flex flex-wrap gap-3 justify-center">{actionButtons}</div>
        </div>
      </main>
    </div>
  );
}

/* ======================================================================== */
/* Sub-components                                                            */
/* ======================================================================== */

function ConfidenceBadge({ confidence }: { confidence?: string }) {
  const [open, setOpen] = useState(false);
  const label = CONFIDENCE_LABEL[confidence ?? "medium"] ?? "Medium";
  const color = CONFIDENCE_COLOR[confidence ?? "medium"] ?? "var(--color-warning)";
  const explanation = CONFIDENCE_EXPLANATION[confidence ?? "medium"] ?? "";

  return (
    <span
      className="relative inline-flex shrink-0 items-center whitespace-nowrap"
      style={{ color: "var(--color-ink)" }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <span
        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border"
        style={{ borderColor: color, backgroundColor: "var(--color-surface)", color: "var(--color-ink)" }}
        title={`Confidence: ${label}. ${explanation}`}
        aria-label={`Confidence: ${label}. ${explanation}`}
      >
        <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
        <span>Confidence: {label}</span>
      </span>
      {open && explanation && (
        <span
          className="absolute z-50 left-0 mt-2 px-2.5 py-2 rounded-lg border text-xs leading-relaxed max-w-[240px] whitespace-normal"
          style={{
            backgroundColor: "var(--color-surface)",
            borderColor: "var(--color-mist)",
            color: "var(--color-graphite)",
            boxShadow: "0 4px 12px rgba(0, 0, 0, 0.5)",
          }}
          role="tooltip"
        >
          {explanation}
        </span>
      )}
    </span>
  );
}

type CitePart = { t: string } | { n: number };

function CitedText({ text, sources, onCite, clampLines = 5 }: { text: string; sources: Fact[]; onCite: (factIndex: number) => void; clampLines?: number }) {
  const [expanded, setExpanded] = useState(false);
  const parts: CitePart[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CITE_RE.exec(text))) {
    if (match.index > lastIndex) parts.push({ t: text.slice(lastIndex, match.index) });
    const factIndex = parseInt(match[2], 10) - 1;
    if (factIndex >= 0 && factIndex < sources.length) parts.push({ n: factIndex });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push({ t: text.slice(lastIndex) });

  const shouldClamp = text.length > 220;
  const clampStyle = expanded || !shouldClamp
    ? {}
    : ({ WebkitLineClamp: String(clampLines), WebkitBoxOrient: "vertical", display: "-webkit-box", overflow: "hidden" } as any);

  return (
    <>
      <span style={{ ...clampStyle, overflowWrap: "break-word" }}>
        {parts.map((part, i) => {
          if ("t" in part) return <span key={`t-${i}`}>{part.t}</span>;
          return (
            <CiteChip key={`c-${i}`} factIndex={part.n} onCite={onCite} />
          );
        })}
      </span>
      {shouldClamp && (
        <button
          onClick={() => setExpanded((prev) => !prev)}
          className="text-xs font-medium ml-1"
          style={{ color: "var(--color-ember)", cursor: "pointer" }}
        >
          {expanded ? "Read less" : "Read more"}
        </button>
      )}
    </>
  );
}

function CiteChip({ factIndex, onCite }: { factIndex: number; onCite: (factIndex: number) => void }) {
  return (
    <button
      onClick={() => onCite(factIndex)}
      className="inline-flex items-center justify-center w-5 h-5 rounded text-[10px] font-bold border transition-colors"
      style={{ borderColor: "var(--color-mist)", backgroundColor: "var(--color-surface)", color: "var(--color-graphite)" }}
      title={`Open source ${factIndex + 1}`}
      aria-label={`Open source ${factIndex + 1}`}
    >
      {factIndex + 1}
    </button>
  );
}

function SourceCard({ fact, number, active, onSelect }: { fact: Fact; number: number; active: boolean; onSelect: () => void }) {
  const el = useRef<HTMLButtonElement>(null);
  // Scroll the active source into view when it becomes active.
  useEffect(() => {
    if (active && el.current) el.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [active]);
  return (
    <button
      ref={el}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className="flex flex-col gap-1.5 rounded-lg border p-3 transition-colors focus-visible:outline-2 focus-visible:outline-2 focus-visible:outline-offset-1"
      role="listitem"
      aria-roledescription="source"
      style={{
        borderColor: active ? "var(--color-ember)" : "var(--color-mist)",
        backgroundColor: active ? "var(--color-ember-50)" : "var(--color-surface)",
        overflowWrap: "break-word",
      }}
    >
      <div className="flex items-start gap-2">
        <span className="flex-shrink-0 inline-flex items-center justify-center w-5 h-5 rounded text-[10px] font-bold border" style={{ borderColor: "var(--color-mist)", backgroundColor: "var(--color-paper)", color: "var(--color-graphite)" }}>
          {number}
        </span>
        <div className="flex-1">
          <span className="text-sm font-medium block" style={{ color: "var(--color-ink)" }}>
            {fact.claim}
          </span>
          <a href={fact.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs mt-1" style={{ color: "var(--color-ember)", textDecoration: "underline" }}>
            {fact.sourceDomain}
          </a>
        </div>
      </div>
      {fact.quote && (
        <blockquote className="text-xs italic border-l-2 pl-2 mt-1" style={{ borderColor: "var(--color-ember)", color: "var(--color-graphite)" }}>
          {fact.quote}
        </blockquote>
      )}
    </button>
  );
}

function SourcesPanel({ facts, activeFactIndex, setActiveFactIndex }: { facts: Fact[]; activeFactIndex: number | null; setActiveFactIndex: (i: number) => void }) {
  const [expanded, setExpanded] = useState(false);
  if (facts.length === 0) return null;

  return (
    <div className="mt-4 space-y-2 pt-4 border-t" style={{ borderColor: "var(--color-mist)" }}>
      <button
        onClick={() => setExpanded((prev) => !prev)}
        className="flex items-center gap-2 w-fit rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors"
        aria-expanded={expanded}
        aria-controls="explore-sources"
        style={{ backgroundColor: "var(--color-surface)", borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
      >
        <span>View {facts.length} source{facts.length !== 1 ? "s" : ""}</span>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-transform ${expanded ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {expanded && (
        <div id="explore-sources" className="mt-2 space-y-2" aria-label="Sources">
          {facts.map((fact, i) => (
            <SourceCard key={fact.factId} fact={fact} number={i + 1} active={activeFactIndex === i} onSelect={() => setActiveFactIndex(i)} />
          ))}
        </div>
      )}
    </div>
  );
}

function formatMoney(value: number, currency: string) {
  if (currency) {
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(value);
    } catch {
      // fall through to plain number
    }
  }
  return new Intl.NumberFormat("en-US").format(value);
}

function PayBandsPanel({ range }: { range: PayBand[] | null }) {
  if (!range || range.length === 0) return null;

  return (
    <div className="space-y-2">
      {range.map((band) => {
        const limited = band.sourceCount < 2;
        return (
          <div key={band.label} className="flex flex-col gap-1" style={{ overflowWrap: "break-word" }}>
            <div className="flex items-baseline gap-2">
              <span className="text-sm font-medium" style={{ color: "var(--color-ink)" }}>
                {band.label}
              </span>
              <span className="text-xs" style={{ color: "var(--color-graphite)" }}>
                {band.sourceCount} source{band.sourceCount !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="flex items-baseline gap-1">
              {limited ? (
                <span className="text-sm" style={{ color: "var(--color-graphite)" }}>Limited data</span>
              ) : (
                <>
                  <span className="text-sm font-medium tabular-nums" style={{ color: "var(--color-ink)" }}>
                    {formatMoney(band.min, band.currency)}
                  </span>
                  <span className="text-xs" style={{ color: "var(--color-graphite)" }}>
                    –
                  </span>
                  <span className="text-sm font-medium tabular-nums" style={{ color: "var(--color-ink)" }}>
                    {formatMoney(band.max, band.currency)}
                  </span>
                  <span className="text-xs" style={{ color: "var(--color-graphite)" }}>
                    {band.currency}
                  </span>
                </>
              )}
            </div>
            <div className="h-1.5 rounded-full overflow-hidden border" style={{ borderColor: "var(--color-mist)", backgroundColor: "var(--color-fog)" }}>
              <div className="h-full rounded-full" style={{ width: "100%", backgroundColor: "var(--color-ember)", opacity: limited ? 0.45 : 1 }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SkillDemandPanel({ sd }: { sd: NonNullable<DimensionResult["skillDemand"]> }) {
  const [showAll, setShowAll] = useState(false);
  const items = [...sd.items].sort((a, b) => b.demandPct - a.demandPct);
  const visible = items.length > 8 && !showAll ? items.slice(0, 8) : items;

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium" style={{ color: "var(--color-graphite)" }}>
        Found in {sd.n} live postings ({sd.searchDate})
      </p>
      {sd.genericOmitted && sd.genericOmitted > 0 && (
        <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
          {sd.genericOmitted} generic term{sd.genericOmitted !== 1 ? "s" : ""} omitted
        </p>
      )}
      <div className="space-y-1.5">
        {visible.map((item) => (
          <div key={item.skill} className="flex items-center gap-2.5" style={{ overflowWrap: "break-word" }}>
            <span className="flex-1 text-sm" style={{ color: "var(--color-ink)" }}>
              {item.skill}
            </span>
            <div className="w-28 h-1.5 rounded-full overflow-hidden border" style={{ borderColor: "var(--color-mist)", backgroundColor: "var(--color-fog)" }}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, item.demandPct))}%`, backgroundColor: "var(--color-ember)" }} />
            </div>
            <span className="w-10 text-right text-sm tabular-nums" style={{ color: "var(--color-graphite)" }}>
              {item.demandPct}%
            </span>
            <span className="w-10 text-right text-xs" style={{ color: "var(--color-graphite)" }}>
              ({item.listingCount})
            </span>
          </div>
        ))}
        {items.length > 8 && !showAll && (
          <button
            onClick={() => setShowAll(true)}
            className="text-xs font-medium"
            style={{ color: "var(--color-ember)", cursor: "pointer" }}
          >
            Show all ({items.length})
          </button>
        )}
      </div>
    </div>
  );
}

function DimensionSkeleton() {
  return (
    <article className="rounded-2xl border p-6" style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)" }}>
      <div className="flex items-start gap-4">
        <div className="flex-shrink-0" style={{ width: 20, height: 20 }} />
        <div className="flex-1 space-y-2">
          <div className="h-4 w-32 rounded" style={{ backgroundColor: "var(--color-mist)" }} />
          <div className="h-3 w-full rounded" style={{ backgroundColor: "var(--color-mist)" }} />
          <div className="h-3 w-5/6 rounded" style={{ backgroundColor: "var(--color-mist)" }} />
        </div>
        <div className="h-6 w-20 rounded" style={{ backgroundColor: "var(--color-mist)" }} />
      </div>
      <div className="mt-4 space-y-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-3 w-3/4 rounded" style={{ backgroundColor: "var(--color-mist)" }} />
        ))}
      </div>
    </article>
  );
}

function DimensionCard({
  dimension,
  colSpan,
  activeFactIndex,
  setActiveFactIndex,
  onRetry,
}: {
  dimension: DimensionResult;
  colSpan: number;
  activeFactIndex: number | null;
  setActiveFactIndex: (i: number) => void;
  onRetry: (e: FormEvent) => void;
}) {
  const [panelError, setPanelError] = useState<string | null>(null);
  const config = DIMENSION_CONFIG[dimension.id] ?? { label: dimension.id, icon: <span>{dimension.id}</span> };
  const loading = dimension.status === "queued";

  if (loading) {
    return <div className={colSpan === 6 ? "lg:col-span-6 min-w-0" : "lg:col-span-12 min-w-0"}><DimensionSkeleton /></div>;
  }

  const body: React.ReactNode = (() => {
    if (dimension.status === "error") {
      return (
        <div className="space-y-2">
          <p className="text-sm" style={{ color: "var(--color-graphite)" }}>Unable to load this dimension.</p>
          <button
            onClick={(e) => {
              e.preventDefault();
              setPanelError(null);
              void onRetry({ preventDefault: () => {} } as FormEvent);
            }}
            className="text-xs font-medium"
            style={{ color: "var(--color-ember)", cursor: "pointer" }}
          >
            Retry
          </button>
        </div>
      );
    }
    if (dimension.status === "not_found") {
      return (
        <p className="text-sm italic" style={{ color: "var(--color-graphite)" }}>
          No verifiable source found for this dimension.
        </p>
      );
    }
    if (dimension.id === "D3" && dimension.skillDemand) {
      return <SkillDemandPanel sd={dimension.skillDemand!} />;
    }
    if (dimension.id === "D4") {
      return <PayBandsPanel range={dimension.range ?? null} />;
    }
    return null;
  })();

  const facts = dimension.facts ?? [];
  const summary = dimension.summary;

  return (
    <article
      className={`${colSpan === 6 ? "lg:col-span-6" : "lg:col-span-12"} min-w-0 rounded-2xl border p-6`}
      style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)", overflowWrap: "break-word" }}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2.5 mb-1">
            <div className="flex-shrink-0" style={{ width: 20, height: 20, color: "var(--color-steel)" }}>
              {config.icon}
            </div>
            <span className="text-xs font-semibold tracking-wider uppercase" style={{ color: "var(--color-graphite)" }}>
              {dimension.id}
            </span>
            <h3 className="text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
              {config.label}
            </h3>
          </div>
          {summary && (
            <p className="text-sm font-medium leading-1.6 mb-2" style={{ color: "var(--color-ink)" }}>
              <CitedText text={summary} sources={facts} onCite={setActiveFactIndex} clampLines={5} />
            </p>
          )}
        </div>
        <ConfidenceBadge confidence={dimension.confidence} />
      </div>

      {body && <div className="mb-3">{body}</div>}

      {panelError && (
        <div className="mt-3 rounded-lg border px-3 py-2 text-sm" style={{ backgroundColor: "var(--color-danger-50)", borderColor: "var(--color-danger)", color: "var(--color-ink)" }}>
          {panelError}
        </div>
      )}

      <SourcesPanel facts={facts} activeFactIndex={activeFactIndex} setActiveFactIndex={setActiveFactIndex} />
    </article>
  );
}

const DEMO_PROFILE: ExploreProfileResponse = {
  exploreId: "demo-ip-lawyer-001",
  role: "Intellectual Property Lawyer",
  location: "Beijing, China",
  mode: "quick",
  coverage: { found: 5, total: 5, missing: [] },
  warnings: [],
  dimensions: [
    {
      id: "D1",
      status: "ok",
      confidence: "medium",
      summary:
        "Intellectual property lawyers in China specialize in defending innovations and trademarks from infringement while offering strategic advice on commercialization and enforcement [1]. When advising international clients on direct investment, Beijing IP lawyers need expertise in matters such as applications, licensing, and litigation [2]. Additionally, a PRC Trademark Attorney in Beijing must have experience in trademark prosecution, review, opposition, invalidation, litigation, and licensing [3].",
      facts: [
        {
          factId: "d1-1",
          dimension: "D1",
          claim: "Intellectual property lawyers in China specialize in defending innovations and trademarks against infringement and providing strategic advice on commercialization and enforcement.",
          valueText: "Infringement defense, commercialization, enforcement",
          geography: "China",
          sourceUrl: "https://www.chinalegalexperts.com/news/intellectual-property-lawyers-in-china",
          sourceDomain: "www.chinalegalexperts.com",
          sourceTier: 2,
          quote: "Intellectual property lawyers in China specialize in defending your innovations and trademarks against infringement, ensuring that the intellectual capital you've invested in is secure.",
          retrievedAt: "2026-12-04T12:00:00Z",
        },
        {
          factId: "d1-2",
          dimension: "D1",
          claim: "An intellectual property lawyer in Beijing advising international clients on direct investment activities should have specialization in IP matters including applications, licensing, and litigation.",
          valueText: "Applications, licensing, litigation",
          geography: "Beijing, China",
          sourceUrl: "https://www.lawcrossing.com/jobs/pa-intellectual-property-jt-attorney-l-Beijing-BEIJING-lc-China-jobs.html",
          sourceDomain: "www.lawcrossing.com",
          sourceTier: 2,
          quote: "Should have specialization in IP matters (including applications, licensing and litigation).",
          retrievedAt: "2026-12-04T12:05:00Z",
        },
        {
          factId: "d1-3",
          dimension: "D1",
          claim: "A PRC Trademark Attorney in Beijing requires experience in trademark prosecution, review, opposition, invalidation, litigation, and licensing.",
          valueText: "Trademark prosecution, opposition, invalidation, litigation, licensing",
          geography: "Beijing, China",
          sourceUrl: "https://www.lawcrossing.com/jobs/pa-intellectual-property-jt-attorney-l-Beijing-BEIJING-lc-China-jobs.html",
          sourceDomain: "www.lawcrossing.com",
          sourceTier: 2,
          quote: "Seeking a PRC Trademark Attorney with experience in trademark prosecution, review, opposition, invalidation, litigation and licensing.",
          retrievedAt: "2026-12-04T12:10:00Z",
        },
      ],
    },
    {
      id: "D2",
      status: "ok",
      confidence: "medium",
      summary:
        "The WIPO-Tongji Master's Program in Intellectual Property Law with Specialization in Design is available to law and non-law graduates who hold a minimum Bachelor's degree [1]. Applicants need to show proof of English proficiency through IELTS 6.5 or TOEFL 95 for non-Chinese citizens, and CET-6 for Chinese citizens [2].",
      facts: [
        {
          factId: "d2-1",
          dimension: "D2",
          claim: "The WIPO-Tongji Master's Program in Intellectual Property Law with Specialization in Design is available to law and non-law graduates holding a minimum Bachelor's degree.",
          valueText: "Bachelor's degree (law or non-law)",
          geography: "China",
          sourceUrl: "https://sicip.tongji.edu.cn/__local/F/EE/74/2C9AB274A59D52600D39FE229D0_02364451_2CF49.pdf?e=.pdf",
          sourceDomain: "sicip.tongji.edu.cn",
          sourceTier: 1,
          quote: "The WIPO-Tongji MIP in Design is a postgraduate program of high quality and is available to law and non-law graduates: 1. Minimum Bachelor's degree from a recognized university (non-Chinese citizens);",
          retrievedAt: "2026-12-04T12:15:00Z",
        },
        {
          factId: "d2-2",
          dimension: "D2",
          claim: "Applicants for the WIPO-Tongji MIP in Design must provide proof of English proficiency via IELTS 6.5 or TOEFL 95 for non-Chinese citizens and CET-6 for Chinese citizens.",
          valueText: "IELTS 6.5 / TOEFL 95 / CET-6",
          geography: "China",
          sourceUrl: "https://sicip.tongji.edu.cn/__local/F/EE/74/2C9AB274A59D52600D39FE229D0_02364451_2CF49.pdf?e=.pdf",
          sourceDomain: "sicip.tongji.edu.cn",
          sourceTier: 1,
          quote: "2. Proof of English proficiency (IELTS 6.5 or TOEFL 95 for non-Chinese citizens and CET-6 for Chinese citizens)",
          retrievedAt: "2026-12-04T12:20:00Z",
        },
      ],
    },
    {
      id: "D3",
      status: "ok",
      confidence: "medium",
      summary:
        "Employers looking for a PRC Trademark Attorney require candidates to have experience in trademark prosecution, review, opposition, invalidation, litigation, and licensing [1].",
      facts: [
        {
          factId: "d3-1",
          dimension: "D3",
          claim: "A PRC Trademark Attorney in Beijing requires experience in trademark prosecution, review, opposition, invalidation, litigation, and licensing.",
          valueText: "Trademark prosecution, review, opposition, invalidation, litigation, licensing",
          geography: "Beijing, China",
          sourceUrl: "https://www.lawcrossing.com/jobs/pa-intellectual-property-jt-attorney-l-Beijing-BEIJING-lc-China-jobs.html",
          sourceDomain: "www.lawcrossing.com",
          sourceTier: 2,
          quote: "Seeking a PRC Trademark Attorney with experience in trademark prosecution, review, opposition, invalidation, litigation and licensing.",
          retrievedAt: "2026-12-04T12:25:00Z",
        },
      ],
      skillDemand: {
        n: 20,
        source: "Tavily job-posting sample",
        searchDate: "2026-12-04",
        items: [
          { skill: "excel", demandPct: 20, listingCount: 4 },
          { skill: "sales", demandPct: 20, listingCount: 4 },
          { skill: "seo", demandPct: 5, listingCount: 1 },
          { skill: "social media marketing", demandPct: 5, listingCount: 1 },
          { skill: "bookkeeping", demandPct: 5, listingCount: 1 },
          { skill: "adobe illustrator", demandPct: 5, listingCount: 1 },
          { skill: "accounting", demandPct: 5, listingCount: 1 },
          { skill: "salesforce", demandPct: 5, listingCount: 1 },
          { skill: "trademark prosecution", demandPct: 5, listingCount: 1 },
          { skill: "trademark licensing", demandPct: 5, listingCount: 1 },
          { skill: "ip litigation", demandPct: 5, listingCount: 1 },
          { skill: "legal research", demandPct: 5, listingCount: 1 },
          { skill: "contract drafting", demandPct: 5, listingCount: 1 },
          { skill: "bilingual mandarin english", demandPct: 5, listingCount: 1 },
        ],
      },
    },
    {
      id: "D4",
      status: "ok",
      confidence: "medium",
      summary:
        "Dimension D4 provides insights and salary data for intellectual property lawyers in the United States from LegalJobs.io [1]. Additionally, it includes information regarding intellectual property lawyers provided by aiApply [2].",
      facts: [
        {
          factId: "d4-1",
          dimension: "D4",
          claim: "Entry-level Intellectual Property attorneys in the US start around $125,000, while experienced senior attorneys can earn $320,000 or more.",
          valueText: "$125,000 - $320,000+",
          geography: "United States",
          sourceUrl: "https://legaljobs.io/practice-area/intellectual-property",
          sourceDomain: "legaljobs.io",
          sourceTier: 2,
          quote: "Entry-level Intellectual Property attorneys start at around $125,000, while experienced senior attorneys can earn $320,000 or more. The top 10% of earners",
          retrievedAt: "2026-12-04T12:30:00Z",
        },
        {
          factId: "d4-2",
          dimension: "D4",
          claim: "aiApply reports a national average salary of $80,000 - $180,000 per year across entry through manager/director levels for Intellectual Property Lawyers.",
          valueText: "$80,000 - $180,000",
          geography: "United States",
          sourceUrl: "https://aiapply.co/salaries/intellectual-property-lawyer",
          sourceDomain: "aiapply.co",
          sourceTier: 3,
          quote: "National Average: $80,000 - $180,000 per year ... Entry Level (0-2 years) $80,000 - $100,000 ... Mid Level (3-5 years) $100,000 - $130,000 ... Senior Level (6-9 years) $130,000 - $160,000 ... Manager/Director (10+ years) $160,000 - $180,000+",
          retrievedAt: "2026-12-04T12:35:00Z",
        },
      ],
      range: null,
    },
    {
      id: "D5",
      status: "ok",
      confidence: "medium",
      summary:
        "Innotract Law operates as a general practice firm in China with approximately 180 staff members and nine offices across the country, handling intellectual property litigation, corporate law, contract law, and other broader legal matters [1]. Within its intellectual property practice, there are six lawyers focused on intellectual property litigation, transaction matters, and general legal matters [2].",
      facts: [
        {
          factId: "d5-1",
          dimension: "D5",
          claim: "In China, Innotract Law operates as a general practice firm handling IP litigation, corporate law, contract law, and other broader legal matters, with approximately 180 staff members and nine offices across the country.",
          valueText: "180 staff, 9 offices in China",
          geography: "China",
          sourceUrl: "https://www.youtube.com/watch?v=e27NPuhmJ5k",
          sourceDomain: "www.youtube.com",
          sourceTier: 3,
          quote: "Innotract Law is a general practice firm handling IP litigation as well as broader legal matters such as corporate law, contract law etc. The firm itself was founded in 2013 by four founding partners and we now grow into a medium-sized firm in China with approximately 180 staff members and nine offices in China.",
          retrievedAt: "2026-12-04T12:40:00Z",
        },
        {
          factId: "d5-2",
          dimension: "D5",
          claim: "On the legal side of Innotract's IP practice in China, there are currently six lawyers focusing on IP litigation, transaction matters, and other general legal matters.",
          valueText: "6 IP lawyers",
          geography: "China",
          sourceUrl: "https://www.youtube.com/watch?v=e27NPuhmJ5k",
          sourceDomain: "www.youtube.com",
          sourceTier: 3,
          quote: "on the legal side we currently have six lawyers focusing on IP litigation transaction matters and other general legal matters",
          retrievedAt: "2026-12-04T12:45:00Z",
        },
      ],
    },
  ],
};
