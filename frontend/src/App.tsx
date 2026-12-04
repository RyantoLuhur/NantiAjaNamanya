import { useEffect, useState } from "react";
import { FeatureShowcaseCards } from "./components/FeatureShowcaseCards";
import { PrecisionRadarCanvas } from "./components/PrecisionRadarCanvas";
import { ConfirmPage } from "./pages/ConfirmPage";
import { GapsPage } from "./pages/GapsPage";
import { IntakePage } from "./pages/IntakePage";
import { RankedJobsPage } from "./pages/RankedJobsPage";
import { RoadmapPage } from "./pages/RoadmapPage";
import { api, storeAccessToken, streamSse, uploadPdf } from "./api/client";
import {
  computeJobMatch,
  deriveSkillConfidence,
  INITIAL_COURSES,
  INITIAL_EDUCATION,
  INITIAL_EXPERIENCE,
  INITIAL_PARSED_SKILLS,
  INITIAL_PROJECTS,
  INITIAL_RANKED_JOBS,
  type CourseItem,
  type IntakePayload,
  type JobPostingItem,
  type MarketSnapshotMeta,
  type ProfileEntry,
  type ReassessSummary,
  type SkillItem,
} from "./types/assessment";

type RouteView = "landing" | "upload" | "confirm" | "jobs" | "gaps" | "roadmap";
const LIVE_SESSION_KEY = "careerradar:liveAssessment";
const LIVE_MODE_KEY = "careerradar:liveMode";

interface PersistedLiveSession {
  version?: number;
  intakeData?: IntakePayload | null;
  skills?: SkillItem[];
  education?: ProfileEntry[];
  projects?: ProfileEntry[];
  experience?: ProfileEntry[];
  courses?: CourseItem[];
  selectedJobId?: string;
  backendJobs?: JobPostingItem[] | null;
  backendMarket?: MarketSnapshotMeta | null;
  cvName?: string;
  searchNotice?: string;
  roadmapJobId?: string;
  roadmapSkill?: string;
  reassessSummary?: ReassessSummary | null;
}

function readLiveSession(): PersistedLiveSession {
  try {
    const saved = JSON.parse(sessionStorage.getItem(LIVE_SESSION_KEY) ?? "{}") as PersistedLiveSession;
    if (saved.version !== 3 && saved.backendJobs?.length) {
      return {
        ...saved,
        backendJobs: null,
        backendMarket: null,
        searchNotice: "Older cached cards included search pages or inaccessible postings, so they were cleared. Run the assessment again to fetch and verify individual job postings.",
      };
    }
    return saved;
  } catch {
    return {};
  }
}

function isLiveRoute(): boolean {
  try {
    return window.location.pathname === "/live" ||
      new URLSearchParams(window.location.search).get("live") === "true" ||
      sessionStorage.getItem(LIVE_MODE_KEY) === "1";
  } catch {
    return window.location.pathname === "/live" ||
      new URLSearchParams(window.location.search).get("live") === "true";
  }
}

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
  if (path === "/roadmap") {
    return { view: "roadmap", isDemo: false };
  }
  if (path === "/live") {
    return { view: "upload", isDemo: false };
  }
  return { view: "landing", isDemo: false };
}

export function App() {
  const [savedLiveSession] = useState(readLiveSession);
  const [route, setRoute] = useState(readRouteFromUrl);
  const [liveMode, setLiveMode] = useState(isLiveRoute);
  const [liveBusy, setLiveBusy] = useState(false);
  const [liveError, setLiveError] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [cvName, setCvName] = useState(savedLiveSession.cvName ?? "CareerRadar user");
  const [backendJobs, setBackendJobs] = useState<JobPostingItem[] | null>(savedLiveSession.backendJobs ?? null);
  const [backendMarket, setBackendMarket] = useState<MarketSnapshotMeta | null>(savedLiveSession.backendMarket ?? null);
  const [backendSearchNotice, setBackendSearchNotice] = useState(savedLiveSession.searchNotice ?? "");
  const [intakeData, setIntakeData] = useState<IntakePayload | null>(savedLiveSession.intakeData ?? null);

  // Profile state is lifted here so edits made in Step 2 drive Step 3 scoring.
  const [skills, setSkills] = useState<SkillItem[]>(savedLiveSession.skills ?? INITIAL_PARSED_SKILLS);
  const [education, setEducation] = useState<ProfileEntry[]>(savedLiveSession.education ?? INITIAL_EDUCATION);
  const [projects, setProjects] = useState<ProfileEntry[]>(savedLiveSession.projects ?? INITIAL_PROJECTS);
  const [experience, setExperience] = useState<ProfileEntry[]>(savedLiveSession.experience ?? INITIAL_EXPERIENCE);
  const [courses, setCourses] = useState<CourseItem[]>(savedLiveSession.courses ?? INITIAL_COURSES);
  const [selectedJobId, setSelectedJobId] = useState<string>(savedLiveSession.selectedJobId ?? INITIAL_RANKED_JOBS[0].id);
  const [gapJob, setGapJob] = useState<JobPostingItem | null>(null);
  const initialParams = new URLSearchParams(window.location.search);
  const [roadmapJobId, setRoadmapJobId] = useState<string>(
    initialParams.get("jobId") ?? savedLiveSession.roadmapJobId ?? savedLiveSession.selectedJobId ?? "",
  );
  const [roadmapSkill, setRoadmapSkill] = useState<string>(
    initialParams.get("skill") ?? savedLiveSession.roadmapSkill ?? "",
  );
  const [reassessBusy, setReassessBusy] = useState(false);
  const [reassessSummary, setReassessSummary] = useState<ReassessSummary | null>(
    savedLiveSession.reassessSummary ?? null,
  );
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

  useEffect(() => {
    if (!liveMode) return;
    try {
      const safeFile = (file: IntakePayload["cvFile"] | null) => file ? {
        name: file.name, sizeBytes: file.sizeBytes, isSample: file.isSample, inspection: file.inspection,
      } : null;
      const safeIntake = intakeData ? {
        ...intakeData,
        cvFile: safeFile(intakeData.cvFile)!,
        curriculumFile: safeFile(intakeData.curriculumFile),
      } : null;
      sessionStorage.setItem(LIVE_MODE_KEY, "1");
      sessionStorage.setItem(LIVE_SESSION_KEY, JSON.stringify({
        version: 3,
        intakeData: safeIntake, skills, education, projects, experience, courses,
        selectedJobId, backendJobs, backendMarket, cvName, searchNotice: backendSearchNotice,
        roadmapJobId, roadmapSkill, reassessSummary,
      } satisfies PersistedLiveSession));
    } catch {
      // Session persistence is best-effort; the current assessment remains usable.
    }
  }, [liveMode, intakeData, skills, education, projects, experience, courses, selectedJobId, backendJobs, backendMarket, backendSearchNotice, cvName, roadmapJobId, roadmapSkill, reassessSummary]);

  const runTransition = (update: () => void) => {
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { finished?: Promise<unknown> };
    };
    if (
      doc.startViewTransition &&
      document.visibilityState === "visible" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      let didUpdate = false;
      try {
        const transition = doc.startViewTransition(() => {
          didUpdate = true;
          update();
        });
        // Browsers may abort an active transition when the tab becomes hidden.
        // The route update already ran; consume that rejection and keep navigation.
        void transition.finished?.catch(() => undefined);
      } catch {
        if (!didUpdate) update();
      }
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
    const nextUrl = intent === "demo" ? "/upload?demo=true" : "/upload?live=true";
    setLiveMode(intent === "assessment");
    setLiveError("");
    if (intent === "assessment") {
      try {
        sessionStorage.setItem(LIVE_MODE_KEY, "1");
        sessionStorage.removeItem(LIVE_SESSION_KEY);
        sessionStorage.removeItem("careerradar:demo");
      } catch { /* Session storage is optional. */ }
      setDemoStarted(false);
    } else {
      try {
        sessionStorage.removeItem(LIVE_MODE_KEY);
        sessionStorage.removeItem(LIVE_SESSION_KEY);
      } catch { /* Session storage is optional. */ }
    }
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
      setBackendJobs(null);
      setBackendMarket(null);
      setBackendSearchNotice("");
      setConfirmError("");
      setRoute({ view: "upload", isDemo: intent === "demo" });
    });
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

  const continueFromIntake = async (payload: IntakePayload) => {
    if (!liveMode) {
      navigateToConfirm(payload);
      return;
    }
    setLiveBusy(true);
    setLiveError("");
    try {
      const cvFile = payload.cvFile.file;
      if (!cvFile) throw new Error("Please select a CV PDF file.");
      const parsedCv = await uploadPdf<{
        name?: string; skills?: Array<{ name: string; level?: string; evidenceType?: string; evidenceNote?: string }>;
        education?: Array<{ title: string; subtitle?: string; detail?: string }>;
        projects?: Array<{ title: string; subtitle?: string; detail?: string }>;
        experience?: Array<{ title: string; subtitle?: string; detail?: string }>;
        warnings?: string[];
      }>("/uploads/cv", cvFile);
      setCvName(parsedCv.name || cvFile.name.replace(/\.pdf$/i, ""));
      const parsedCurriculum = payload.curriculumFile?.file
        ? await uploadPdf<{ courses?: Array<{ courseName: string; year?: string | null; sourcePage?: string | null }> }>(
            "/uploads/curriculum", payload.curriculumFile.file,
          )
        : { courses: [] };

      setSkills((parsedCv.skills ?? []).map((skill, index) => ({
        id: `cv-skill-${index}`,
        name: skill.name,
        level: ["Beginner", "Intermediate", "Advanced"].includes(skill.level ?? "")
          ? skill.level as SkillItem["level"] : "Beginner",
        evidenceType: skill.evidenceType === "Project evidence" || skill.evidenceType === "Self-assessed"
          ? skill.evidenceType : "CV mention",
        confirmed: false,
        evidenceNote: skill.evidenceNote ?? "",
      })));
      const toEntries = (items: Array<{ title: string; subtitle?: string; detail?: string }> = []) =>
        items.map((item, index) => ({ id: `cv-entry-${index}`, title: item.title, subtitle: item.subtitle ?? "", detail: item.detail ?? "" }));
      setEducation(toEntries(parsedCv.education));
      setProjects(toEntries(parsedCv.projects));
      setExperience(toEntries(parsedCv.experience));
      setCourses((parsedCurriculum.courses ?? []).map((course, index) => ({
        id: `course-${index}`, courseName: course.courseName,
        year: (course.year as CourseItem["year"]) ?? null,
        sourcePage: course.sourcePage ?? payload.curriculumFile?.name ?? null,
      })));
      navigateToConfirm(payload);
    } catch (reason) {
      setLiveError((reason as Error).message);
    } finally {
      setLiveBusy(false);
    }
  };

  const navigateToJobs = () => {
    window.history.pushState({}, "", "/jobs");
    runTransition(() => {
      setRoute({ view: "jobs", isDemo: false });
    });
    window.scrollTo({ top: 0 });
  };

  const confirmAndRunAssessment = async () => {
    if (!liveMode) {
      navigateToJobs();
      return;
    }
    if (!intakeData?.targetRole.trim() || !intakeData.locationPreference?.trim()) {
      setConfirmError("Add a target role and search location in Step 1 before running a live assessment.");
      return;
    }
    if (intakeData.curriculumFile && courses.some((course) => !course.courseName.trim() || !course.year)) {
      setConfirmError("Choose a study year for every course before running the assessment.");
      return;
    }
    setConfirmBusy(true);
    setConfirmError("");
    try {
      const user = await api<{ id: string; accessToken: string }>("/users", {
        method: "POST",
        body: JSON.stringify({
          name: cvName || "CareerRadar user",
          studyStatus: intakeData.studyStatus,
          currentYear: intakeData.studyStatus === "studying" ? intakeData.studyYear : null,
          targetRole: intakeData.targetRole,
          roleFamily: intakeData.targetRole,
          locationPreference: intakeData.locationPreference,
          education: education.map((entry) => [entry.title, entry.subtitle, entry.detail].filter(Boolean).join(" · ")).join("\n"),
          projects: projects.map((project) => ({
            name: project.title,
            description: [project.subtitle, project.detail].filter(Boolean).join(" · "),
            technologies: project.subtitle.split(/[·,]/).map((value) => value.trim()).filter(Boolean),
          })),
          skills: skills.filter((skill) => skill.name.trim()).map((skill) => ({
            name: skill.name.trim(), level: skill.level, evidenceType: skill.evidenceType,
            confidence: deriveSkillConfidence(skill), confirmed: skill.confirmed,
            evidenceNote: skill.evidenceNote,
          })),
          courses: intakeData.curriculumFile
            ? courses.map((course) => ({
                courseName: course.courseName.trim(),
                year: course.year,
                sourcePage: course.sourcePage ?? intakeData.curriculumFile?.name ?? null,
              }))
            : [],
        }),
      });
      storeAccessToken(user.accessToken);
      sessionStorage.setItem("careerradar:userId", user.id);
      await api(`/users/${user.id}/confirm`, {
        method: "POST",
        body: JSON.stringify({ profile: true, curriculum: Boolean(intakeData.curriculumFile && courses.length > 0) }),
      });
      const run = await api<{ id: string }>(`/users/${user.id}/target-role`, {
        method: "POST",
        body: JSON.stringify({
          targetRole: intakeData.targetRole,
          roleFamily: intakeData.targetRole,
          locationPreference: intakeData.locationPreference,
          startAssessment: true,
        }),
      });
      if (!run?.id) throw new Error("The backend did not return an assessment run.");
      sessionStorage.setItem("careerradar:runId", run.id);

      await waitForRunCompletion(run.id);
      await loadRunResults(run.id, intakeData);
      setReassessSummary(null);
      navigateToJobs();
    } catch (reason) {
      setConfirmError((reason as Error).message);
    } finally {
      setConfirmBusy(false);
    }
  };

  async function waitForRunCompletion(runId: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        stopSse();
        window.clearInterval(pollTimer);
        if (err) reject(err);
        else resolve();
      };

      const checkRun = async () => {
        try {
          const runResult = await api<{ status: string; error?: string | null }>(`/runs/${runId}`);
          if (runResult.status === "completed") finish();
          else if (runResult.status === "failed") finish(new Error(runResult.error || "The live assessment failed."));
        } catch {
          // Keep waiting; SSE or next poll will resolve or fail.
        }
      };

      const stopSse = streamSse(
        `/runs/${runId}/events`,
        (ev) => {
          try {
            const parsed = JSON.parse(ev.data) as { status?: string; message?: string };
            if (parsed.status === "failed" && parsed.message) {
              void checkRun();
            }
          } catch {
            // Ignore malformed event chunk.
          }
        },
        () => {
          void checkRun().then(() => {
            if (!settled) finish();
          });
        },
        () => {
          void checkRun();
        },
      );

      const pollTimer = window.setInterval(() => {
        void checkRun();
      }, 2500);

      window.setTimeout(() => {
        finish(new Error("The live assessment is taking longer than expected. Please try again shortly."));
      }, 360000);
    });
  }

  async function loadRunResults(runId: string, intake: IntakePayload | null): Promise<void> {
    const result = await api<{ jobs: Array<Record<string, unknown>>; result: Record<string, unknown> }>(`/runs/${runId}/jobs`);
    const jobs = result.jobs.map((job) => ({
      id: String(job.id), roleFamily: String(job.roleFamily ?? ""), title: String(job.title ?? ""),
      company: String(job.company ?? ""), location: String(job.location ?? ""),
      searchLocation: job.searchLocation ? String(job.searchLocation) : undefined,
      source: String(job.source ?? ""),
      dateFound: String(job.dateFound ?? ""),
      postingDate: job.postingDate ? String(job.postingDate) : undefined,
      description: job.description ? String(job.description) : undefined,
      originalUrl: String(job.originalUrl ?? ""),
      matchScore: Number(job.matchScore ?? 0), validationStatus: String(job.validationStatus ?? "Inaccessible") as JobPostingItem["validationStatus"],
      fromSavedRun: Boolean(job.fromSavedRun),
      matchedSkills: (job.matchedSkills as string[] | undefined) ?? [],
      missingSkills: (job.missingSkills as string[] | undefined) ?? [],
      unconfirmedSkills: (job.unconfirmedSkills as string[] | undefined) ?? [],
      experienceNote: String(job.experienceNote ?? ""),
    }));
    setBackendJobs(jobs);
    const meta = result.result;
    const provider = String(meta.provider ?? "");
    const sample = (meta.sample as Record<string, unknown> | undefined) ?? {};
    const searchLocation = String(meta.searchLocation ?? sample.scope ?? intake?.locationPreference ?? "worldwide");
    const searchedAt = String(meta.searchedAt ?? sample.period ?? "");
    const validator = (meta.validator as { confidence?: string; warnings?: string[] } | undefined) ?? {};
    const searchWarning = validator.warnings?.find((warning) =>
      /No search API key|Live search failed|no permitted results/i.test(warning),
    );
    if (provider === "Live search unavailable") {
      setBackendSearchNotice(searchWarning?.includes("No search API key")
        ? `Live job search is unavailable for ${searchLocation}: Tavily API key is not configured. Add CAREERRADAR_SEARCH_API_KEY to backend/.env.`
        : `Tavily search ran for ${searchLocation}, but it did not return accessible individual job pages with extracted requirements. Search-result/category pages and inaccessible postings were excluded. ${searchWarning ?? "Try a more specific target role or another location."}`);
    } else if (meta.byFixture) {
      setBackendSearchNotice(`Static sample data (offline demo, dated ${searchedAt || "N/A"}) shown for ${searchLocation}. Not a current or verified live listing.`);
    } else if (provider.startsWith("Saved run")) {
      setBackendSearchNotice(`Showing a saved search from ${searchedAt} for ${searchLocation}. It was not rechecked during this run, so postings are marked unverifiable.`);
    } else {
      setBackendSearchNotice("");
    }
    const rawDemand = (meta.demand as Array<Record<string, unknown>> | undefined) ?? [];
    setBackendMarket({
      roleFamily: String(meta.roleFamily ?? jobs[0]?.roleFamily ?? intake?.targetRole ?? ""),
      roleLabel: String(meta.roleLabel ?? intake?.targetRole ?? ""),
      totalListings: Number(meta.validPostings ?? sample.n ?? 0),
      source: provider || String(sample.source ?? "Live search"),
      period: searchedAt,
      scope: searchLocation,
      byFixture: Boolean(meta.byFixture),
      validatorConfidence: validator.confidence ? String(validator.confidence) : undefined,
      validatorWarnings: Array.isArray(validator.warnings) ? validator.warnings.map(String) : [],
      stats: rawDemand.map((stat) => {
        const skillName = String(stat.skill ?? "");
        const lower = skillName.trim().toLowerCase();
        const foundSkill = skills.find((s) => s.name.trim().toLowerCase() === lower);
        const status = jobs[0]?.matchedSkills.some((s) => s.toLowerCase() === lower) || (foundSkill && deriveSkillConfidence(foundSkill) !== "Low")
          ? "matched"
          : jobs[0]?.unconfirmedSkills.some((s) => s.toLowerCase() === lower) || Boolean(foundSkill)
            ? "prove"
            : "learn";
        return {
          skill: skillName,
          demandPct: Number(stat.demandPct ?? 0),
          listingCount: Number(stat.listingCount ?? 0),
          status,
          requirementType: stat.requirementType ? String(stat.requirementType) : undefined,
          requiredCount: stat.requiredCount !== undefined ? Number(stat.requiredCount) : undefined,
          preferredCount: stat.preferredCount !== undefined ? Number(stat.preferredCount) : undefined,
        };
      }),
    });
    if (jobs[0]) setSelectedJobId(jobs[0].id);
    if (meta.reassessSummary || Array.isArray(meta.newPostings) || Array.isArray(meta.promotedSkills)) {
      const newPostings = ((meta.newPostings as Array<Record<string, unknown>> | undefined) ?? []).map((p) => ({
        id: String(p.id ?? ""),
        title: String(p.title ?? ""),
        company: String(p.company ?? ""),
        url: String(p.url ?? ""),
      }));
      const promotedSkills = ((meta.promotedSkills as unknown[] | undefined) ?? []).map(String);
      if (meta.reassessSummary) {
        setReassessSummary({
          summary: String(meta.reassessSummary),
          newPostings,
          promotedSkills,
          searchedAt,
        });
      }
    }
  }

  const runReassess = async () => {
    const userId = sessionStorage.getItem("careerradar:userId");
    if (!liveMode || !userId) return;
    setReassessBusy(true);
    try {
      const run = await api<{ id: string }>(`/users/${userId}/reassess`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (!run?.id) throw new Error("The backend did not return a reassessment run.");
      sessionStorage.setItem("careerradar:runId", run.id);
      await waitForRunCompletion(run.id);
      await loadRunResults(run.id, intakeData);
      navigateToJobs();
    } catch (reason) {
      setBackendSearchNotice((reason as Error).message);
    } finally {
      setReassessBusy(false);
    }
  };

  const navigateToGaps = (job: JobPostingItem) => {
    if (liveMode) {
      const userId = sessionStorage.getItem("careerradar:userId");
      if (userId) {
        void api(`/users/${userId}/target-job`, {
          method: "POST",
          body: JSON.stringify({ jobId: job.id }),
        }).catch(() => undefined);
      }
    }
    window.history.pushState({}, "", "/gaps");
    runTransition(() => {
      setGapJob(job);
      setSelectedJobId(job.id);
      setRoute({ view: "gaps", isDemo: false });
    });
    window.scrollTo({ top: 0 });
  };

  const navigateToRoadmap = (jobId: string, skill: string) => {
    const nextUrl = `/roadmap?jobId=${encodeURIComponent(jobId)}&skill=${encodeURIComponent(skill)}`;
    window.history.pushState({}, "", nextUrl);
    runTransition(() => {
      setRoadmapJobId(jobId);
      setRoadmapSkill(skill);
      setRoute({ view: "roadmap", isDemo: false });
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
    } else if (step === 5 && roadmapJobId && roadmapSkill) {
      const nextUrl = `/roadmap?jobId=${encodeURIComponent(roadmapJobId)}&skill=${encodeURIComponent(roadmapSkill)}`;
      window.history.pushState({}, "", nextUrl);
      runTransition(() => setRoute({ view: "roadmap", isDemo: false }));
    }
    window.scrollTo({ top: 0 });
  };

  const confirmSkill = (skillName: string) => {
    const targetLower = skillName.trim().toLowerCase();
    const nextSkills = skills.map((skill) =>
      skill.name.trim().toLowerCase() === targetLower
        ? {
            ...skill,
            confirmed: true,
            evidenceNote: skill.evidenceNote.includes("Confirmed by student")
              ? skill.evidenceNote
              : `${skill.evidenceNote} Confirmed by student during review.`,
          }
        : skill,
    );
    setSkills(nextSkills);
    if (liveMode) {
      const userId = sessionStorage.getItem("careerradar:userId");
      if (userId) {
        void api(`/users/${userId}/skills`, {
          method: "PUT",
          body: JSON.stringify({
            skills: nextSkills.filter((s) => s.name.trim()).map((s) => ({
              name: s.name.trim(),
              level: s.level,
              evidenceType: s.evidenceType,
              confidence: deriveSkillConfidence(s),
              confirmed: s.confirmed,
              evidenceNote: s.evidenceNote,
            })),
          }),
        }).catch(() => undefined);
      }
      setBackendJobs((prev) =>
        prev
          ? prev.map((job) => {
              const promoted = job.unconfirmedSkills.filter((s) => s.toLowerCase() === targetLower);
              if (!promoted.length) return job;
              return {
                ...job,
                matchedSkills: [...job.matchedSkills, ...promoted],
                unconfirmedSkills: job.unconfirmedSkills.filter((s) => s.toLowerCase() !== targetLower),
              };
            })
          : prev,
      );
    }
  };

  const deleteCvData = async () => {
    if (liveMode) {
      const userId = sessionStorage.getItem("careerradar:userId");
      if (userId) {
        try {
          await api(`/users/${userId}/cv?scope=all`, { method: "DELETE" });
        } catch {
          // Proceed with clearing client session state even if profile was not yet saved.
        }
      }
    }
    setSkills([]);
    setEducation([]);
    setProjects([]);
    setExperience([]);
    setBackendJobs(null);
    setBackendMarket(null);
    setBackendSearchNotice("");
    setReassessSummary(null);
    setIntakeData((prev) => (prev ? { ...prev, cvFile: { name: "CV deleted", sizeBytes: 0 } } : null));
    try {
      sessionStorage.removeItem(LIVE_SESSION_KEY);
      sessionStorage.removeItem("careerradar:runId");
      sessionStorage.removeItem("careerradar:selectedJobId");
    } catch { /* ignore */ }
    navigateToUpload(liveMode ? "assessment" : "demo");
  };

  if (route.view === "roadmap") {
    const activeJob =
      backendJobs?.find((j) => j.id === (roadmapJobId || selectedJobId)) ??
      INITIAL_RANKED_JOBS.find((j) => j.id === (roadmapJobId || selectedJobId)) ??
      gapJob ??
      null;
    return (
      <RoadmapPage
        jobId={roadmapJobId || activeJob?.id || ""}
        skillName={roadmapSkill}
        liveMode={liveMode}
        jobTitleHint={activeJob?.title}
        companyHint={activeJob?.company}
        onNavigateStep={navigateStep}
        onBackToGaps={() => navigateStep(4)}
        onBackHome={navigateHome}
        onReassess={liveMode ? () => void runReassess() : undefined}
        reassessBusy={reassessBusy}
      />
    );
  }

  if (route.view === "gaps") {
    const baseJob =
      backendJobs?.find((j) => j.id === selectedJobId) ??
      INITIAL_RANKED_JOBS.find((j) => j.id === selectedJobId) ??
      gapJob ??
      null;
    const fallbackJob = baseJob ? (backendJobs ? baseJob : computeJobMatch(baseJob, skills)) : null;
    return (
      <GapsPage
        job={fallbackJob}
        confirmedSkills={skills}
        courses={courses}
        studyYear={intakeData?.studyYear ?? "Year 3"}
        targetRole={intakeData?.targetRole}
        hasCurriculum={intakeData ? Boolean(intakeData.curriculumFile) : true}
        liveMode={liveMode}
        onNavigateStep={navigateStep}
        onOpenRoadmap={navigateToRoadmap}
        onReassess={liveMode ? () => void runReassess() : undefined}
        reassessBusy={reassessBusy}
        reassessSummary={reassessSummary}
        onConfirmSkill={confirmSkill}
        onBackHome={navigateHome}
      />
    );
  }

  if (route.view === "jobs") {
    return (
      <RankedJobsPage
        targetRole={intakeData?.targetRole}
        confirmedSkills={skills}
        selectedJobId={selectedJobId}
        jobsOverride={liveMode ? backendJobs ?? [] : undefined}
        marketOverride={liveMode ? backendMarket ?? undefined : undefined}
        emptyResultsMessage={liveMode ? backendSearchNotice : undefined}
        onSelectJobId={setSelectedJobId}
        onNavigateStep={navigateStep}
        onAnalyzeGaps={navigateToGaps}
        onReassess={liveMode ? () => void runReassess() : undefined}
        reassessBusy={reassessBusy}
        reassessSummary={reassessSummary}
        onConfirmSkill={confirmSkill}
        onBackHome={navigateHome}
        sampleNotice={liveMode
          ? backendSearchNotice || null
          : intakeData || demoStarted
            ? null
            : "No CV session found — showing sample data. Start from Step 1 to use your own file."}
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
        onConfirm={confirmAndRunAssessment}
        onDeleteCvData={deleteCvData}
        onBackHome={navigateHome}
        confirmBusy={confirmBusy}
        confirmError={confirmError}
        extractionNotice={liveMode ? "Gemini extracted this profile from your uploaded CV. Review and edit it before running the assessment." : "Preview extraction shown from the demo. Edit, add, or remove any item below before continuing."}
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
        onContinue={continueFromIntake}
        onBackHome={navigateHome}
        busy={liveMode && liveBusy}
        error={liveMode ? liveError : ""}
        requireAssessmentDetails={liveMode}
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
              onClick={() => navigateToUpload("assessment")}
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
                onClick={() => navigateToUpload("assessment")}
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
                    onClick={() => navigateToUpload("assessment")}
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
