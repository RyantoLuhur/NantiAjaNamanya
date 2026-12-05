import { useEffect, useState, type FormEvent } from "react";
import { api, IS_DUMMY_MODE, storeAccessToken, type ApiError } from "../api/client";
import { PlotosMark } from "../components/PlotosMark";
import { RoadmapPage } from "./RoadmapPage";
import type { JobPostingItem } from "../types/assessment";

interface Library {
  jobs: { id: string; title: string; company: string; url: string }[];
  roadmaps: { id: string; jobId: string; skill: string | null; title: string; company: string; summary: string }[];
}

function clearSession() {
  for (const key of Object.keys(sessionStorage)) {
    if (key.startsWith("careerradar:")) sessionStorage.removeItem(key);
  }
}

function hostnameOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "original posting";
  }
}

export function AccountPage() {
  const [account, setAccount] = useState(sessionStorage.getItem("careerradar:account"));
  const [register, setRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [library, setLibrary] = useState<Library | null>(null);
  const [active, setActive] = useState<{ job: JobPostingItem; skill: string; roadmapId: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!account) return;
    let current = true;
    api<Library>(`/users/${account}/library`)
      .then((result) => {
        if (current) setLibrary(result);
      })
      .catch((err: ApiError) => {
        if (!current) return;
        if (err.status === 401) {
          clearSession();
          setAccount(null);
        }
        setError(err.message);
      });
    return () => {
      current = false;
    };
  }, [account, refresh]);

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string; accessToken: string }>(
        register ? "/auth/register" : "/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email: email.trim(), password }),
        },
      );
      if (result.id !== sessionStorage.getItem("careerradar:userId")) clearSession();
      storeAccessToken(result.accessToken);
      sessionStorage.setItem("careerradar:userId", result.id);
      sessionStorage.setItem("careerradar:account", result.id);
      setAccount(result.id);
      setPassword("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function action(work: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (active) {
    const back = () => {
      setActive(null);
      setRefresh((n) => n + 1);
    };
    return (
      <RoadmapPage
        libraryRoadmapId={active.roadmapId}
        jobs={[active.job]}
        jobId={active.job.id}
        skillName={active.skill}
        liveMode
        onBackHome={back}
        onBackToGaps={back}
        onNavigateStep={back}
      />
    );
  }

  return (
    <div
      className="workspace-screen min-h-screen flex flex-col"
      style={{ backgroundColor: "var(--color-fog)" }}
    >
      {/* Top Navigation Bar */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          backgroundColor: "var(--color-paper)",
          borderColor: "var(--color-mist)",
        }}
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="/"
            className="flex items-center gap-2 text-sm sm:text-base font-semibold tracking-tight rounded focus-visible:outline-2 focus-visible:outline-offset-4"
            style={{ color: "var(--color-ink)", outlineColor: "var(--color-ember)" }}
          >
            <PlotosMark />
            <span className="workspace-wordmark">plotos</span>
          </a>

          <div className="flex items-center gap-2.5">
            {account && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    try {
                      await api("/auth/logout", { method: "POST" });
                    } catch (err) {
                      if ((err as ApiError).status !== 401) throw err;
                    }
                    clearSession();
                    window.location.replace("/");
                  })
                }
                className="text-xs font-medium px-3.5 py-2 rounded-[12px] border transition-colors cursor-pointer disabled:opacity-45"
                style={{
                  backgroundColor: "var(--color-fog)",
                  borderColor: "var(--color-mist)",
                  color: "var(--color-graphite)",
                }}
              >
                Sign out
              </button>
            )}
            <a
              href="/"
              className="text-xs font-medium px-3.5 py-2 rounded-[12px] border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
                color: "var(--color-ink)",
                outlineColor: "var(--color-ember)",
              }}
            >
              Back to Overview
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center py-10 sm:py-14">
        {!account ? (
          /* Unauthenticated Sign In / Create Account */
          <div className="w-full max-w-[440px] mx-auto px-5 sm:px-6 space-y-6">
            <div className="space-y-2">
              <p
                className="text-xs font-semibold uppercase tracking-[0.06em]"
                style={{ color: "var(--color-ember)" }}
              >
                Workspace Access
              </p>
              <h1
                className="text-3xl sm:text-4xl font-semibold leading-[1.12]"
                style={{ color: "var(--color-ink)", letterSpacing: "-0.025em" }}
              >
                {register ? "Create your account" : "Sign in to Plotos"}
              </h1>
              <p className="text-sm leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                {register
                  ? "Save your bookmarked job postings and skill roadmaps across sessions."
                  : "Access your saved job postings, gap analyses, and learning roadmaps."}
              </p>
            </div>

            <section
              className="rounded-[12px] overflow-hidden border"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
              }}
            >
              {/* Segmented Mode Switcher */}
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 p-1.5 gap-1.5 border-b"
                style={{
                  backgroundColor: "var(--color-fog)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!register}
                  disabled={busy}
                  onClick={() => {
                    setRegister(false);
                    setError("");
                  }}
                  className="py-2 rounded-[8px] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: !register ? "var(--color-carbon)" : "transparent",
                    color: !register ? "var(--color-on-action)" : "var(--color-graphite)",
                  }}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={register}
                  disabled={busy}
                  onClick={() => {
                    setRegister(true);
                    setError("");
                  }}
                  className="py-2 rounded-[8px] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  style={{
                    backgroundColor: register ? "var(--color-carbon)" : "transparent",
                    color: register ? "var(--color-on-action)" : "var(--color-graphite)",
                  }}
                >
                  Create account
                </button>
              </div>

              <form onSubmit={authenticate} className="p-6 sm:p-7 space-y-5">
                {IS_DUMMY_MODE && (
                  <div
                    role="status"
                    className="rounded-[10px] px-3.5 py-2.5 border text-xs leading-relaxed"
                    style={{
                      backgroundColor: "var(--color-warning-50)",
                      borderColor: "var(--color-warning-100)",
                      color: "var(--color-warning)",
                    }}
                  >
                    Preview mode is active (<code>VITE_ENABLE_LIVE_API=false</code>). Run Vite without <code>--mode dummy</code> to sign in against the backend.
                  </div>
                )}
                {error && (
                  <div
                    role="alert"
                    className="rounded-[10px] px-3.5 py-2.5 border text-xs font-medium leading-relaxed"
                    style={{
                      backgroundColor: "var(--color-danger-50)",
                      borderColor: "var(--color-danger-100)",
                      color: "var(--color-danger)",
                    }}
                  >
                    {error}
                  </div>
                )}

                <div className="space-y-2">
                  <label
                    htmlFor="auth-email"
                    className="block text-sm font-semibold"
                    style={{ color: "var(--color-ink)" }}
                  >
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    maxLength={254}
                    disabled={busy}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@university.edu"
                    className="w-full rounded-[12px] px-3.5 py-2.5 text-sm border focus:outline-none focus:border-[var(--color-ember)] disabled:opacity-60"
                    style={{
                      backgroundColor: "var(--color-fog)",
                      borderColor: "var(--color-mist)",
                      color: "var(--color-ink)",
                    }}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="auth-password"
                      className="block text-sm font-semibold"
                      style={{ color: "var(--color-ink)" }}
                    >
                      Password
                    </label>
                    {register && (
                      <span className="text-xs" style={{ color: "var(--color-pewter)" }}>
                        10+ characters
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={10}
                      maxLength={256}
                      disabled={busy}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete={register ? "new-password" : "current-password"}
                      placeholder="Enter your password"
                      className="w-full rounded-[12px] pl-3.5 pr-16 py-2.5 text-sm border focus:outline-none focus:border-[var(--color-ember)] disabled:opacity-60"
                      style={{
                        backgroundColor: "var(--color-fog)",
                        borderColor: "var(--color-mist)",
                        color: "var(--color-ink)",
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-[8px] text-xs font-medium cursor-pointer"
                      style={{ color: "var(--color-pewter)" }}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy || !email.trim() || password.length < 10}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-[12px] border transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: "var(--color-action)",
                    borderColor: "var(--color-mist)",
                    color: "var(--color-on-action)",
                  }}
                >
                  {busy ? (
                    <>
                      <span
                        className="inline-block w-3.5 h-3.5 border-2 border-transparent border-t-current rounded-full animate-spin"
                        aria-hidden="true"
                      />
                      <span>{register ? "Creating account…" : "Signing in…"}</span>
                    </>
                  ) : (
                    <span>{register ? "Create account" : "Sign in"}</span>
                  )}
                </button>
              </form>
            </section>

            <p className="text-center text-xs" style={{ color: "var(--color-pewter)" }}>
              Prefer to try first?{" "}
              <a
                href="/live"
                className="font-semibold underline underline-offset-2"
                style={{ color: "var(--color-ember)" }}
              >
                Start an assessment without signing in
              </a>
            </p>
          </div>
        ) : (
          /* Authenticated Workspace */
          <div className="w-full max-w-[1060px] mx-auto px-5 sm:px-8 space-y-6 self-start">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="space-y-1.5">
                <p
                  className="text-xs font-semibold uppercase tracking-[0.06em]"
                  style={{ color: "var(--color-ember)" }}
                >
                  Account · Saved Library
                </p>
                <h1
                  className="text-3xl sm:text-4xl font-semibold leading-[1.12]"
                  style={{ color: "var(--color-ink)", letterSpacing: "-0.025em" }}
                >
                  My workspace
                </h1>
                <p className="text-sm leading-relaxed max-w-[60ch]" style={{ color: "var(--color-graphite)" }}>
                  Resume a saved learning roadmap or open any job posting you bookmarked.
                </p>
              </div>

              <a
                href="/live"
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-[12px] border transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--color-action)",
                  borderColor: "var(--color-mist)",
                  color: "var(--color-on-action)",
                }}
              >
                <span>Start new assessment</span>
                <span aria-hidden="true">→</span>
              </a>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-[12px] px-4 py-3 border flex flex-wrap items-center justify-between gap-3 text-xs font-medium"
                style={{
                  backgroundColor: "var(--color-danger-50)",
                  borderColor: "var(--color-danger-100)",
                  color: "var(--color-danger)",
                }}
              >
                <span>{error}</span>
                {!library && (
                  <button
                    type="button"
                    onClick={() => {
                      setError("");
                      setRefresh((n) => n + 1);
                    }}
                    className="underline underline-offset-2 font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {!library ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6" role="status" aria-label="Loading workspace">
                {[0, 1].map((idx) => (
                  <div
                    key={idx}
                    className="rounded-[12px] p-6 border space-y-4 animate-pulse"
                    style={{
                      backgroundColor: "var(--color-paper)",
                      borderColor: "var(--color-mist)",
                    }}
                  >
                    <div className="h-5 w-32 rounded" style={{ backgroundColor: "var(--color-mist)" }} />
                    <div className="h-14 w-full rounded-[10px]" style={{ backgroundColor: "var(--color-fog)" }} />
                    <div className="h-14 w-full rounded-[10px]" style={{ backgroundColor: "var(--color-fog)" }} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                {/* Saved Jobs */}
                <section
                  className="rounded-[12px] p-6 border space-y-4"
                  style={{
                    backgroundColor: "var(--color-paper)",
                    borderColor: "var(--color-mist)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold" style={{ color: "var(--color-ink)" }}>
                      Saved jobs
                    </h2>
                    <span
                      className="text-xs font-semibold px-2.5 py-0.5 rounded-[6px] tabular-nums"
                      style={{ backgroundColor: "var(--color-fog)", color: "var(--color-graphite)" }}
                    >
                      {library.jobs.length}
                    </span>
                  </div>

                  {!library.jobs.length ? (
                    <div
                      className="rounded-[10px] p-5 border text-xs leading-relaxed space-y-2"
                      style={{
                        backgroundColor: "var(--color-fog)",
                        borderColor: "var(--color-mist)",
                        color: "var(--color-graphite)",
                      }}
                    >
                      <p className="font-semibold" style={{ color: "var(--color-ink)" }}>
                        No saved jobs yet
                      </p>
                      <p>
                        Run an assessment and bookmark job postings to keep quick links to the original listings here.
                      </p>
                    </div>
                  ) : (
                    <ul className="space-y-2.5">
                      {library.jobs.map((job) => (
                        <li
                          key={job.id}
                          className="rounded-[10px] p-4 border flex items-start justify-between gap-3"
                          style={{
                            backgroundColor: "var(--color-fog)",
                            borderColor: "var(--color-mist)",
                          }}
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm font-semibold truncate" style={{ color: "var(--color-ink)" }}>
                              {job.title}
                            </p>
                            <p className="text-xs truncate" style={{ color: "var(--color-graphite)" }}>
                              {job.company} · {hostnameOf(job.url)}
                            </p>
                            <a
                              href={job.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 pt-0.5"
                              style={{ color: "var(--color-ember)" }}
                            >
                              View posting ↗
                            </a>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void action(async () => {
                                await api(`/users/${account}/saved-jobs/${job.id}`, {
                                  method: "DELETE",
                                });
                                setLibrary({
                                  ...library,
                                  jobs: library.jobs.filter((item) => item.id !== job.id),
                                });
                              })
                            }
                            className="text-xs font-medium px-2.5 py-1.5 rounded-[8px] border shrink-0 cursor-pointer disabled:opacity-45"
                            style={{
                              backgroundColor: "var(--color-paper)",
                              borderColor: "var(--color-mist)",
                              color: "var(--color-graphite)",
                            }}
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Saved Roadmaps */}
                <section
                  className="rounded-[12px] p-6 border space-y-4"
                  style={{
                    backgroundColor: "var(--color-paper)",
                    borderColor: "var(--color-mist)",
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold" style={{ color: "var(--color-ink)" }}>
                      Saved roadmaps
                    </h2>
                    <span
                      className="text-xs font-semibold px-2.5 py-0.5 rounded-[6px] tabular-nums"
                      style={{ backgroundColor: "var(--color-fog)", color: "var(--color-graphite)" }}
                    >
                      {library.roadmaps.length}
                    </span>
                  </div>

                  {!library.roadmaps.length ? (
                    <div
                      className="rounded-[10px] p-5 border text-xs leading-relaxed space-y-2"
                      style={{
                        backgroundColor: "var(--color-fog)",
                        borderColor: "var(--color-mist)",
                        color: "var(--color-graphite)",
                      }}
                    >
                      <p className="font-semibold" style={{ color: "var(--color-ink)" }}>
                        No saved roadmaps yet
                      </p>
                      <p>
                        Pick a skill gap in Step 4, generate a personalized plan in Step 5, and click Save to track your progress here.
                      </p>
                    </div>
                  ) : (
                    <ul className="space-y-2.5">
                      {library.roadmaps.map((plan) => (
                        <li
                          key={plan.id}
                          className="rounded-[10px] p-4 border space-y-2.5"
                          style={{
                            backgroundColor: "var(--color-fog)",
                            borderColor: "var(--color-mist)",
                          }}
                        >
                          <div className="space-y-0.5">
                            <p className="text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                              {plan.skill || plan.title}
                            </p>
                            <p className="text-xs" style={{ color: "var(--color-pewter)" }}>
                              {plan.company}
                            </p>
                          </div>
                          {plan.summary && (
                            <p className="text-xs leading-relaxed line-clamp-2" style={{ color: "var(--color-graphite)" }}>
                              {plan.summary}
                            </p>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void action(async () => {
                                const job = await api<JobPostingItem>(`/jobs/${plan.jobId}`);
                                setActive({
                                  job,
                                  skill: plan.skill || plan.title,
                                  roadmapId: plan.id,
                                });
                              })
                            }
                            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-[10px] border cursor-pointer disabled:opacity-45"
                            style={{
                              backgroundColor: "var(--color-paper)",
                              borderColor: "var(--color-mist)",
                              color: "var(--color-ink)",
                            }}
                          >
                            <span>Open roadmap</span>
                            <span aria-hidden="true">→</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
