import { useEffect, useState } from "react";
import { FeatureShowcaseCards } from "./components/FeatureShowcaseCards";
import { PrecisionRadarCanvas } from "./components/PrecisionRadarCanvas";
import { ConfirmPage } from "./pages/ConfirmPage";
import { GapsPage } from "./pages/GapsPage";
import { IntakePage } from "./pages/IntakePage";
import { RankedJobsPage } from "./pages/RankedJobsPage";
import { ConnectedFlow } from "./pages/ConnectedFlow";
import {
  computeJobMatch,
  INITIAL_COURSES,
  INITIAL_EDUCATION,
  INITIAL_EXPERIENCE,
  INITIAL_PARSED_SKILLS,
  INITIAL_PROJECTS,
  INITIAL_RANKED_JOBS,
  type CourseItem,
  type IntakePayload,
  type JobPostingItem,
  type ProfileEntry,
  type SkillItem,
} from "./types/assessment";

type RouteView = "landing" | "upload" | "confirm" | "jobs" | "gaps" | "live";

function readRouteFromUrl(): { view: RouteView; isDemo: boolean } {
  const path = window.location.pathname;
  const params = new URLSearchParams(window.location.search);
  if (path === "/upload") {
    return { view: "upload", isDemo: params.get("demo") === "true" };
  }
  if (path === "/confirm") {
    return { view: "confirm", isDemo: false };
  }
  if (path === "/jobs") {
    return { view: "jobs", isDemo: false };
  }
  if (path === "/gaps") {
    return { view: "gaps", isDemo: false };
  }
  if (path === "/live") {
    return { view: "live", isDemo: false };
  }
  return { view: "landing", isDemo: false };
}

export function App() {
  const [route, setRoute] = useState(readRouteFromUrl);
  const [intakeData, setIntakeData] = useState<IntakePayload | null>(null);

  // Profile state is lifted here so edits made in Step 2 drive Step 3 scoring.
  const [skills, setSkills] = useState<SkillItem[]>(INITIAL_PARSED_SKILLS);
  const [education, setEducation] = useState<ProfileEntry[]>(INITIAL_EDUCATION);
  const [projects, setProjects] = useState<ProfileEntry[]>(INITIAL_PROJECTS);
  const [experience, setExperience] = useState<ProfileEntry[]>(INITIAL_EXPERIENCE);
  const [courses, setCourses] = useState<CourseItem[]>(INITIAL_COURSES);
  const [selectedJobId, setSelectedJobId] = useState<string>(INITIAL_RANKED_JOBS[0].id);
  const [gapJob, setGapJob] = useState<JobPostingItem | null>(null);
  const [demoStarted, setDemoStarted] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem("careerradar:demo") === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onPopState = () => setRoute(readRouteFromUrl());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const runTransition = (update: () => void) => {
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };
    if (
      doc.startViewTransition &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      doc.startViewTransition(update);
    } else {
      update();
    }
  };

  const resetProfile = () => {
    setSkills(INITIAL_PARSED_SKILLS);
    setEducation(INITIAL_EDUCATION);
    setProjects(INITIAL_PROJECTS);
    setExperience(INITIAL_EXPERIENCE);
    setCourses(INITIAL_COURSES);
    setSelectedJobId(INITIAL_RANKED_JOBS[0].id);
    setGapJob(null);
  };

  const navigateToUpload = (intent: "assessment" | "demo") => {
    const nextUrl = intent === "demo" ? "/upload?demo=true" : "/upload";
    if (intent === "demo") {
      try {
        window.sessionStorage.setItem("careerradar:demo", "1");
      } catch {
        // Session storage is optional; the flow still works without it.
      }
      setDemoStarted(true);
    }
    window.history.pushState({}, "", nextUrl);
    runTransition(() => {
      resetProfile();
      setIntakeData(null);
      setRoute({ view: "upload", isDemo: intent === "demo" });
    });
    window.scrollTo({ top: 0 });
  };

  const navigateToLive = () => {
    window.history.pushState({}, "", "/live");
    runTransition(() => setRoute({ view: "live", isDemo: false }));
    window.scrollTo({ top: 0 });
  };

  const navigateToConfirm = (payload: IntakePayload) => {
    window.history.pushState({}, "", "/confirm");
    runTransition(() => {
      setIntakeData(payload);
      setRoute({ view: "confirm", isDemo: false });
    });
    window.scrollTo({ top: 0 });
  };

  const navigateToJobs = () => {
    window.history.pushState({}, "", "/jobs");
    runTransition(() => {
      setRoute({ view: "jobs", isDemo: false });
    });
    window.scrollTo({ top: 0 });
  };

  const navigateToGaps = (job: JobPostingItem) => {
    window.history.pushState({}, "", "/gaps");
    runTransition(() => {
      setGapJob(job);
      setSelectedJobId(job.id);
      setRoute({ view: "gaps", isDemo: false });
    });
    window.scrollTo({ top: 0 });
  };

  const navigateHome = () => {
    window.history.pushState({}, "", "/");
    runTransition(() => {
      setRoute({ view: "landing", isDemo: false });
    });
    window.scrollTo({ top: 0 });
  };

  const navigateStep = (step: 1 | 2 | 3 | 4 | 5) => {
    if (step === 1) {
      window.history.pushState({}, "", "/upload");
      runTransition(() => setRoute({ view: "upload", isDemo: false }));
    } else if (step === 2) {
      window.history.pushState({}, "", "/confirm");
      runTransition(() => setRoute({ view: "confirm", isDemo: false }));
    } else if (step === 3) {
      window.history.pushState({}, "", "/jobs");
      runTransition(() => setRoute({ view: "jobs", isDemo: false }));
    } else if (step === 4) {
      window.history.pushState({}, "", "/gaps");
      runTransition(() => setRoute({ view: "gaps", isDemo: false }));
    }
    window.scrollTo({ top: 0 });
  };

  const confirmSkill = (skillName: string) => {
    setSkills((prev) =>
      prev.map((skill) =>
        skill.name.trim().toLowerCase() === skillName.trim().toLowerCase()
          ? {
              ...skill,
              confirmed: true,
              evidenceNote: skill.evidenceNote.includes("Confirmed by student")
                ? skill.evidenceNote
                : `${skill.evidenceNote} Confirmed by student during review.`,
            }
          : skill,
      ),
    );
  };

  if (route.view === "gaps") {
    const baseJob =
      INITIAL_RANKED_JOBS.find((j) => j.id === selectedJobId) ??
      gapJob ??
      null;
    const fallbackJob = baseJob ? computeJobMatch(baseJob, skills) : null;
    return (
      <GapsPage
        job={fallbackJob}
        confirmedSkills={skills}
        courses={courses}
        studyYear={intakeData?.studyYear ?? "Year 3"}
        targetRole={intakeData?.targetRole}
        hasCurriculum={intakeData ? Boolean(intakeData.curriculumFile) : true}
        onNavigateStep={navigateStep}
        onConfirmSkill={confirmSkill}
        onBackHome={navigateHome}
      />
    );
  }

  if (route.view === "live") {
    return <ConnectedFlow onBack={navigateHome} />;
  }

  if (route.view === "jobs") {
    return (
      <RankedJobsPage
        targetRole={intakeData?.targetRole}
        confirmedSkills={skills}
        selectedJobId={selectedJobId}
        onSelectJobId={setSelectedJobId}
        onNavigateStep={navigateStep}
        onAnalyzeGaps={navigateToGaps}
        onConfirmSkill={confirmSkill}
        onBackHome={navigateHome}
        sampleNotice={
          intakeData || demoStarted
            ? null
            : "No CV session found — showing sample data. Start from Step 1 to use your own file."
        }
      />
    );
  }

  if (route.view === "confirm") {
    const fallbackIntake: IntakePayload = intakeData ?? {
      cvFile: { name: "Alex_Tan_Year3_AI_CV.pdf", sizeBytes: 412_000, isSample: true },
      studyStatus: "studying",
      studyYear: "Year 3",
      curriculumFile: { name: "University_Curriculum_Sample.pdf", sizeBytes: 685_000, isSample: true },
      targetRole: "Junior AI Engineer",
    };
    return (
      <ConfirmPage
        intake={fallbackIntake}
        skills={skills}
        education={education}
        projects={projects}
        experience={experience}
        courses={courses}
        onUpdateSkills={setSkills}
        onUpdateEducation={setEducation}
        onUpdateProjects={setProjects}
        onUpdateExperience={setExperience}
        onUpdateCourses={setCourses}
        onNavigateStep={navigateStep}
        onConfirm={navigateToJobs}
        onBackHome={navigateHome}
        sampleNotice={
          intakeData || demoStarted
            ? null
            : "No CV session found — showing sample data. Start from Step 1 to use your own file."
        }
      />
    );
  }

  if (route.view === "upload") {
    return (
      <IntakePage
        key={route.isDemo ? "demo" : "fresh"}
        initialDemo={route.isDemo}
        initialData={intakeData}
        onContinue={navigateToConfirm}
        onBackHome={navigateHome}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-paper)" }}>
      {/* Top Announcement Bar (#15191e Carbon) */}
      <div style={{ backgroundColor: "var(--color-carbon)" }} className="py-2 px-4 text-center">
        <p className="text-xs font-medium text-white">
          Evidence-first career intelligence for students in any major.{" "}
          <button
            type="button"
            onClick={() => navigateToUpload("demo")}
            className="font-semibold underline underline-offset-2 cursor-pointer"
            style={{ color: "var(--color-ember)" }}
          >
            Try the sample demo
          </button>
        </p>
      </div>

      {/* Primary Navigation Bar (#ffffff Paper) */}
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          backgroundColor: "var(--color-paper)",
          borderColor: "var(--color-mist)",
        }}
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <a
            href="#"
            className="flex items-center gap-2 text-base font-semibold tracking-tight rounded focus-visible:outline-2 focus-visible:outline-offset-4"
            style={{ color: "var(--color-ink)", outlineColor: "var(--color-ember)" }}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 22 22"
              fill="none"
              aria-hidden="true"
              style={{ color: "var(--color-ember)" }}
            >
              <rect x="2" y="2" width="18" height="18" rx="5" fill="currentColor" />
              <circle cx="11" cy="11" r="4.5" stroke="#ffffff" strokeWidth="1.75" />
              <path d="M11 6.5V3.5M15.5 11H18.5" stroke="#ffffff" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
            <span>CareerRadar AI</span>
          </a>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium">
            <a href="#how-it-works" className="hover:underline underline-offset-4" style={{ color: "var(--color-ink)" }}>
              How it works
            </a>
            <a href="#why-careerradar" className="hover:underline underline-offset-4" style={{ color: "var(--color-ink)" }}>
              Why CareerRadar
            </a>
          </nav>

          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={() => navigateToUpload("demo")}
              className="hidden sm:inline-block text-sm font-medium hover:underline underline-offset-4 cursor-pointer"
              style={{ color: "var(--color-ink)" }}
            >
              Try the sample demo
            </button>
            <button
              type="button"
              onClick={navigateToLive}
              className="text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{
                backgroundColor: "var(--color-ember)",
                color: "var(--color-paper)",
                borderRadius: "12px",
                padding: "8px 16px",
                outlineColor: "var(--color-ember)",
              }}
            >
              Start Assessment
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section (Paper Canvas, Single Ember + Precision Radar Canvas) */}
        <section className="relative overflow-hidden py-16 sm:py-24 lg:py-28" style={{ backgroundColor: "var(--color-paper)" }}>
          <PrecisionRadarCanvas />
          <div className="relative z-10 max-w-3xl mx-auto px-5 sm:px-8 text-center space-y-6">
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
                Evidence-First Career Intelligence
              </p>
              <h1
                className="text-4xl sm:text-5xl lg:text-[64px] font-semibold leading-[1.02]"
                style={{ color: "var(--color-ink)", letterSpacing: "-0.03em" }}
              >
                See what employers ask for and what to build next.
              </h1>
              <p
                className="text-base sm:text-xl leading-[1.45] max-w-[52ch] mx-auto"
                style={{ color: "var(--color-graphite)", letterSpacing: "-0.01em" }}
              >
                Upload your CV and optional university curriculum. CareerRadar AI ranks real
                postings against your confirmed skills, separates future coursework from real
                gaps, and builds a verified learning roadmap.
              </p>
            </div>

            {/* Brex CTA Pair: Ember Filled + Ghost Link with Ember Icon */}
            <div className="flex flex-wrap items-center justify-center gap-6 pt-2">
              <button
                type="button"
                onClick={navigateToLive}
                className="text-base font-semibold transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
                style={{
                  backgroundColor: "var(--color-ember)",
                  color: "var(--color-paper)",
                  borderRadius: "12px",
                  padding: "12px 24px",
                  outlineColor: "var(--color-ember)",
                }}
              >
                Start Assessment
              </button>
              <button
                type="button"
                onClick={() => navigateToUpload("demo")}
                className="inline-flex items-center gap-2 text-sm font-medium hover:underline underline-offset-4 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 rounded"
                style={{ color: "var(--color-ink)", outlineColor: "var(--color-ember)" }}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 20 20"
                  fill="none"
                  aria-hidden="true"
                  style={{ color: "var(--color-ember)" }}
                >
                  <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M8.5 7.2 13 10l-4.5 2.8V7.2Z" fill="currentColor" />
                </svg>
                <span>Try the sample demo</span>
              </button>
            </div>

            <p className="text-xs pt-3" style={{ color: "var(--color-pewter)" }}>
              Deterministic scoring · Sample size, source, and date on every claim · All majors worldwide
            </p>
          </div>
        </section>

        {/* Feature Showcase Cards (Fog Section + Paper 12px Cards) */}
        <FeatureShowcaseCards />

        {/* Closing Stage: CTA + Trust Pillars (Paper Band) */}
        <section id="why-careerradar" className="py-16 sm:py-20" style={{ backgroundColor: "var(--color-paper)" }}>
          <div className="max-w-[1200px] mx-auto px-5 sm:px-8">
            <div
              className="rounded-[12px] p-7 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center border"
              style={{
                backgroundColor: "var(--color-fog)",
                borderColor: "var(--color-mist)",
              }}
            >
              <div className="lg:col-span-5 space-y-4">
                <h2
                  className="text-2xl sm:text-4xl font-semibold leading-[1.15]"
                  style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}
                >
                  Built for every student, private by design.
                </h2>
                <p className="text-base leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                  Go from CV upload to a verified learning roadmap in under 3 minutes.
                </p>
                <div className="flex flex-wrap items-center gap-5 pt-2">
                  <button
                    type="button"
                    onClick={navigateToLive}
                    className="text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{
                      backgroundColor: "var(--color-ember)",
                      color: "var(--color-paper)",
                      borderRadius: "12px",
                      padding: "10px 20px",
                      outlineColor: "var(--color-ember)",
                    }}
                  >
                    Start Assessment
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateToUpload("demo")}
                    className="text-sm font-medium hover:underline underline-offset-4 cursor-pointer"
                    style={{ color: "var(--color-ink)" }}
                  >
                    Try the sample demo
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-3">
                {[
                  {
                    title: "All majors worldwide",
                    desc: "Adapts to your coursework, projects, and target roles in any discipline.",
                  },
                  {
                    title: "Skills-only matching",
                    desc: "Scored strictly from your confirmed skills and courses, never personal traits.",
                  },
                  {
                    title: "Private to your session",
                    desc: "Your CV is never shared with recruiters or third parties.",
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="rounded-[12px] p-4 sm:p-5 flex items-start gap-3.5 border"
                    style={{
                      backgroundColor: "var(--color-paper)",
                      borderColor: "var(--color-mist)",
                    }}
                  >
                    <span
                      className="mt-1.5 h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: "var(--color-ember)" }}
                      aria-hidden="true"
                    />
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                        {item.title}
                      </h3>
                      <p className="text-sm leading-relaxed" style={{ color: "var(--color-graphite)" }}>
                        {item.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Abyss Dark Footer (#000710) */}
      <footer style={{ backgroundColor: "var(--color-abyss)" }} className="py-14">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-2.5">
            <div className="text-base font-semibold text-white">CareerRadar AI</div>
            <p className="text-sm" style={{ color: "var(--color-mist)" }}>
              Understand the market. Identify your gaps. Build your future.
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-white">Workflow</h3>
            <ul className="space-y-2 text-sm" style={{ color: "var(--color-mist)" }}>
              <li><a href="#how-it-works" className="hover:text-white">Profile & Curriculum</a></li>
              <li><a href="#how-it-works" className="hover:text-white">Ranked Job Matching</a></li>
              <li><a href="#how-it-works" className="hover:text-white">Verified Roadmap</a></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-white">Trust & Privacy</h3>
            <ul className="space-y-2 text-sm" style={{ color: "var(--color-mist)" }}>
              <li><a href="#why-careerradar" className="hover:text-white">Verified Links</a></li>
              <li><a href="#why-careerradar" className="hover:text-white">Skills-Only Matching</a></li>
              <li><a href="#why-careerradar" className="hover:text-white">Session Privacy</a></li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-white">Note</h3>
            <p className="text-sm" style={{ color: "var(--color-mist)" }}>
              Match scores measure skill overlap against job requirements, not hiring probability.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
