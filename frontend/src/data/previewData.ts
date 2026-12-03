export type PreviewTabId = "profile" | "jobs" | "gaps" | "roadmap";

export interface PreviewTab {
  id: PreviewTabId;
  step: string;
  label: string;
}

export const PREVIEW_TABS: PreviewTab[] = [
  { id: "profile", step: "01", label: "Profile & Curriculum" },
  { id: "jobs", step: "02", label: "Ranked Jobs" },
  { id: "gaps", step: "03", label: "Gap & Coverage" },
  { id: "roadmap", step: "04", label: "Verified Roadmap" },
];

export interface ProfileSkillRow {
  skill: string;
  level: string;
  evidenceType: "Project evidence" | "CV mention" | "Self-assessed";
  confidence: "High" | "Low" | "Confirmed";
}

export const PROFILE_SKILLS: ProfileSkillRow[] = [
  { skill: "Python", level: "Intermediate", evidenceType: "Project evidence", confidence: "High" },
  { skill: "SQL", level: "Beginner", evidenceType: "CV mention", confidence: "Low" },
  { skill: "Scikit-learn", level: "Intermediate", evidenceType: "Project evidence", confidence: "High" },
  { skill: "FastAPI", level: "None", evidenceType: "Self-assessed", confidence: "Confirmed" },
];

export interface CurriculumCourseRow {
  code: string;
  title: string;
  term: string;
  mappedTo: string;
}

export const CURRICULUM_COURSES: CurriculumCourseRow[] = [
  { code: "Y2", title: "Data Structures", term: "Year 2", mappedTo: "Prerequisite · title only" },
  { code: "Y3", title: "Principles of Database Systems", term: "Year 3", mappedTo: "SQL · title match" },
  { code: "Y3", title: "Introduction to Cloud Computing", term: "Year 3", mappedTo: "Cloud · broad title" },
  { code: "Y4", title: "MLOps & Model Deployment", term: "Year 4", mappedTo: "Deployment · later year" },
];

export interface RankedJobRow {
  title: string;
  company: string;
  location: string;
  source: string;
  dateFound: string;
  matchScore: number;
  matchedCount: string;
  missingSummary: string;
  status: "Verified active" | "Snapshot";
}

export const RANKED_JOBS: RankedJobRow[] = [
  {
    title: "Junior AI / ML Engineer",
    company: "Axiata Digital Labs",
    location: "Kuala Lumpur",
    source: "Verified Listing",
    dateFound: "28 Nov 2026",
    matchScore: 76,
    matchedCount: "6 of 8 required",
    missingSummary: "Missing: Docker, FastAPI (unconfirmed: SQL)",
    status: "Verified active",
  },
  {
    title: "AI Engineering Intern",
    company: "Carsome Tech",
    location: "Petaling Jaya",
    source: "Verified Listing",
    dateFound: "02 Dec 2026",
    matchScore: 71,
    matchedCount: "5 of 7 required",
    missingSummary: "Missing: PyTorch serving, REST API testing",
    status: "Verified active",
  },
  {
    title: "Junior Data Analyst",
    company: "Grab Malaysia",
    location: "Petaling Jaya",
    source: "Verified Listing",
    dateFound: "27 Nov 2026",
    matchScore: 64,
    matchedCount: "4 of 7 required",
    missingSummary: "Missing: Power BI, A/B testing statistics",
    status: "Verified active",
  },
];

export type CoverageStatus =
  | "Covered"
  | "Scheduled for a later year"
  | "Not found in the provided curriculum"
  | "Unclear";

export type CoverageConfidence = "High" | "Medium" | "Low";
export type GapType = "learn" | "prove" | "scheduled" | "unclear";
export type RequirementWeight = "Required" | "Preferred";

export interface GapRow {
  skill: string;
  current: string;
  target: string;
  priority: "High" | "Medium" | "Low";
  demandCitation: string;
  coverage: CoverageStatus;
  coverageConfidence: CoverageConfidence;
  mappingReason: string;
  courseNote: string;
  gapType: GapType;
  requirementWeight: RequirementWeight;
}

export const GAP_ROWS: GapRow[] = [
  {
    skill: "SQL (Joins & Window Functions)",
    current: "Beginner (CV only)",
    target: "Intermediate",
    priority: "High",
    demandCitation: "62% of 41 recent AI Engineer postings",
    coverage: "Covered",
    coverageConfidence: "Medium",
    mappingReason:
      "Title match only: “Principles of Database Systems” (Year 3). The title confirms the topic but not your level, so confirm it or link a project.",
    courseNote: "Principles of Database Systems (Year 3)",
    gapType: "prove",
    requirementWeight: "Required",
  },
  {
    skill: "FastAPI Model Serving",
    current: "None",
    target: "Beginner",
    priority: "High",
    demandCitation: "54% of 41 recent AI Engineer postings",
    coverage: "Unclear",
    coverageConfidence: "Low",
    mappingReason:
      "Title match only: “MLOps & Model Deployment” (Year 4) suggests deployment, but FastAPI is not named in the course title. Marked unclear, not “not found”.",
    courseNote: "MLOps & Model Deployment (Year 4)",
    gapType: "learn",
    requirementWeight: "Required",
  },
  {
    skill: "Docker Containerization",
    current: "None",
    target: "Beginner",
    priority: "Medium",
    demandCitation: "49% of 41 recent AI Engineer postings",
    coverage: "Scheduled for a later year",
    coverageConfidence: "Medium",
    mappingReason:
      "Title match only: “MLOps & Model Deployment” (Year 4). You are in Year 3, so this course is scheduled later and is not an urgent gap.",
    courseNote: "MLOps & Model Deployment (Year 4)",
    gapType: "scheduled",
    requirementWeight: "Required",
  },
  {
    skill: "Cloud Deployment Basics",
    current: "None",
    target: "Beginner",
    priority: "Low",
    demandCitation: "31% of 41 recent AI Engineer postings",
    coverage: "Unclear",
    coverageConfidence: "Low",
    mappingReason:
      "Title match only: “Introduction to Cloud Computing” (Year 3). The title is broad and the upload has no syllabus detail, so coverage cannot be confirmed.",
    courseNote: "Introduction to Cloud Computing (Year 3)",
    gapType: "unclear",
    requirementWeight: "Preferred",
  },
];

export interface RoadmapLink {
  title: string;
  provider: string;
  meta: string;
}

export interface RoadmapTaskPreview {
  phase: string;
  duration: string;
  title: string;
  advice: string;
  milestone: string;
  status: "Completed (evidence linked)" | "In progress" | "Not started";
  links: RoadmapLink[];
}

export const ROADMAP_TASKS: RoadmapTaskPreview[] = [
  {
    phase: "Phase 1",
    duration: "Week 1 to 2",
    title: "Prove SQL proficiency with real analytical queries",
    advice:
      "SQL appears in 62% of 41 Junior AI Engineer listings (dataset, Nov 2026), and your CV currently lists it without project proof. Complete a focused query portfolio to raise confidence from Low to High.",
    milestone: "Public GitHub repo with 10 documented window-function and join queries.",
    status: "Completed (evidence linked)",
    links: [
      {
        title: "PostgreSQL Tutorial: Window Functions",
        provider: "Official Docs",
        meta: "Beginner · Free · Checked 02 Dec 2026",
      },
    ],
  },
  {
    phase: "Phase 2",
    duration: "Week 3 to 4",
    title: "Wrap your classifier in a FastAPI inference service",
    advice:
      "API serving appears in 54% of 41 listings and was not found in the provided curriculum. Building one small inference endpoint closes your highest-priority unmapped gap.",
    milestone: "Working /predict endpoint with Pydantic validation and README on GitHub.",
    status: "In progress",
    links: [
      {
        title: "FastAPI Tutorial: User Guide",
        provider: "fastapi.tiangolo.com",
        meta: "Beginner · Free · Checked 02 Dec 2026",
      },
      {
        title: "Get Started with Docker",
        provider: "docs.docker.com",
        meta: "Beginner · Free · Checked 02 Dec 2026",
      },
    ],
  },
];

export interface AgentStep {
  name: string;
  role: string;
  rule: string;
}

export const AGENT_PIPELINE: AgentStep[] = [
  {
    name: "Orchestrator",
    role: "Plans your full assessment or reassessment and coordinates every step.",
    rule: "Keeps every step aligned with your target role.",
  },
  {
    name: "Profile Analyst",
    role: "Reads your CV and optional curriculum to map skills and course outcomes.",
    rule: "Waits for your confirmation before scoring runs.",
  },
  {
    name: "Market Intelligence",
    role: "Finds relevant postings, normalizes requirements, and calculates skill demand.",
    rule: "Uses exact math for every match score and percentage.",
  },
  {
    name: "Career Coach",
    role: "Orders your roadmap by prerequisite, writes clear advice, and finds free resources.",
    rule: "Checks every learning link live before showing it.",
  },
  {
    name: "Evidence Validator",
    role: "Audits sample sizes, job links, and curriculum claims before anything appears.",
    rule: "Automatically retries once if a link or claim fails.",
  },
];
