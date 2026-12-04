export type PreviewPanel = "requirements" | "curriculum" | "roadmap";
export interface PreviewTrack {
  id: string; label: string; role: string; alternative: string; skill: string; matched: string[]; score: number;
  course: string; outcome: string; laterSkill: string; laterCourse: string; uncertainSkill: string; absentSkill: string;
  topics: [string, string, string, string]; project: string;
}
// Design examples only: these are not live vacancies, real curricula, or measured scores.
export const PLOTOS_TRACKS: PreviewTrack[] = [
  { id: "data", label: "Data & Analytics", role: "Junior Data Analyst", alternative: "Data Analyst Intern", skill: "SQL", matched: ["Excel", "Python", "Data visualization"], score: 78,
    course: "Database Systems · Year 2", outcome: "Write relational queries using joins and aggregation.", laterSkill: "Data warehousing", laterCourse: "Data Platforms · Year 4", uncertainSkill: "Experiment design", absentSkill: "Power BI",
    topics: ["Queries, filters & joins", "Aggregation & window functions", "A sales analysis portfolio", "Document and share your queries"], project: "A documented SQL analysis of a public sales dataset." },
  { id: "computing", label: "Computing & AI", role: "Junior AI Engineer", alternative: "Machine Learning Intern", skill: "Model evaluation", matched: ["Python", "Git", "Data preparation"], score: 72,
    course: "Machine Learning · Year 3", outcome: "Compare models using held-out data and evaluation metrics.", laterSkill: "Model deployment", laterCourse: "Production ML · Year 4", uncertainSkill: "Cloud architecture", absentSkill: "API testing",
    topics: ["Metrics & validation sets", "Cross-validation & error analysis", "An evaluation report", "Publish reproducible results"], project: "A reproducible model evaluation notebook with an error analysis." },
  { id: "business", label: "Business", role: "Marketing Analyst Intern", alternative: "Junior Marketing Analyst", skill: "Campaign analysis", matched: ["Excel", "Market research", "Communication"], score: 74,
    course: "Marketing Analytics · Year 3", outcome: "Evaluate campaign performance using acquisition and conversion metrics.", laterSkill: "Marketing strategy", laterCourse: "Strategic Marketing · Year 4", uncertainSkill: "Attribution modeling", absentSkill: "SQL",
    topics: ["Campaign metrics", "Segment and compare results", "A campaign performance report", "Present your recommendations"], project: "A campaign analysis using a public or synthetic dataset." },
  { id: "health", label: "Health Sciences", role: "Public Health Research Assistant", alternative: "Public Health Research Intern", skill: "Research synthesis", matched: ["Research methods", "Academic writing", "Data collection"], score: 69,
    course: "Evidence-based Practice · Year 3", outcome: "Critically appraise research and summarize evidence quality.", laterSkill: "Program evaluation", laterCourse: "Public Health Practice · Year 4", uncertainSkill: "Statistical modeling", absentSkill: "Data visualization",
    topics: ["Framing a research question", "Appraise and compare evidence", "A public literature summary", "Document sources and limitations"], project: "An evidence summary using published public-health research; no patient data." },
  { id: "design", label: "Design", role: "Junior UX Designer", alternative: "UX Design Intern", skill: "Usability testing", matched: ["Wireframing", "Figma", "Visual design"], score: 76,
    course: "Interaction Design · Year 3", outcome: "Plan usability studies and synthesize observations into design changes.", laterSkill: "Design systems", laterCourse: "Advanced Product Design · Year 4", uncertainSkill: "Accessibility auditing", absentSkill: "Product analytics",
    topics: ["Test goals & research questions", "Build a moderated test plan", "A usability study case study", "Explain your design decisions"], project: "A consent-based usability case study with anonymized findings." },
];
export const PHASE_TITLES = ["Foundations", "Guided practice", "Portfolio project", "Proof"];
export const PHASE_HOURS = [4, 6, 8, 2];
