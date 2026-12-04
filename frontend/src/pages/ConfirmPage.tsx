import { useState } from "react";
import { WorkspaceStepper } from "../components/WorkspaceStepper";
import {
  deriveSkillConfidence,
  type ConfidenceLevel,
  type CourseItem,
  type EvidenceType,
  type IntakePayload,
  type ProfileEntry,
  type SkillItem,
  type SkillLevel,
} from "../types/assessment";

interface ConfirmPageProps {
  intake: IntakePayload;
  skills: SkillItem[];
  education: ProfileEntry[];
  projects: ProfileEntry[];
  experience: ProfileEntry[];
  courses: CourseItem[];
  onUpdateSkills: React.Dispatch<React.SetStateAction<SkillItem[]>>;
  onUpdateEducation: React.Dispatch<React.SetStateAction<ProfileEntry[]>>;
  onUpdateProjects: React.Dispatch<React.SetStateAction<ProfileEntry[]>>;
  onUpdateExperience: React.Dispatch<React.SetStateAction<ProfileEntry[]>>;
  onUpdateCourses: React.Dispatch<React.SetStateAction<CourseItem[]>>;
  onNavigateStep: (step: 1 | 2 | 3 | 4 | 5) => void;
  onConfirm: () => void | Promise<void>;
  onDeleteCvData?: () => void | Promise<void>;
  onBackHome: () => void;
  confirmBusy?: boolean;
  confirmError?: string;
  extractionNotice?: string | null;
  sampleNotice?: string | null;
}

type ProfileTab = "skills" | "education" | "projects" | "experience" | "courses";

const CONFIDENCE_STYLE: Record<ConfidenceLevel, { bg: string; ink: string; label: string }> = {
  High: {
    bg: "var(--color-positive-50)",
    ink: "var(--color-positive)",
    label: "High (Project-linked)",
  },
  Medium: {
    bg: "var(--color-warning-50)",
    ink: "var(--color-warning)",
    label: "Medium (Confirmed)",
  },
  Low: {
    bg: "var(--color-danger-50)",
    ink: "var(--color-danger)",
    label: "Low (CV-only)",
  },
};

export function ConfirmPage({
  intake,
  skills,
  education,
  projects,
  experience,
  courses,
  onUpdateSkills,
  onUpdateEducation,
  onUpdateProjects,
  onUpdateExperience,
  onUpdateCourses,
  onNavigateStep,
  onConfirm,
  onDeleteCvData,
  onBackHome,
  confirmBusy = false,
  confirmError = "",
  extractionNotice = null,
  sampleNotice = null,
}: ConfirmPageProps) {
  const isCurriculumOnly =
    intake.mode === "check_curriculum" ||
    (!intake.cvFile && courses.length > 0 && skills.length === 0);
  const [activeTab, setActiveTab] = useState<ProfileTab>(isCurriculumOnly ? "courses" : "skills");
  const [validationError, setValidationError] = useState<string | null>(null);

  const hasEmptySkillName = skills.some((s) => s.name.trim().length === 0);
  const unconfirmedCount = skills.filter((s) => !s.confirmed && s.evidenceType === "CV mention").length;

  const updateSkill = (id: string, patch: Partial<SkillItem>) => {
    setValidationError(null);
    onUpdateSkills((prev) => prev.map((sk) => (sk.id === id ? { ...sk, ...patch } : sk)));
  };

  const addSkill = () => {
    setValidationError(null);
    onUpdateSkills((prev) => [
      ...prev,
      {
        id: `sk-${Date.now()}`,
        name: "",
        level: "Beginner",
        evidenceType: "Self-assessed",
        confirmed: true,
        evidenceNote: "Added manually during confirmation.",
      },
    ]);
  };

  const confirmAllCvSkills = () => {
    setValidationError(null);
    onUpdateSkills((prev) =>
      prev.map((sk) =>
        sk.evidenceType === "CV mention" && !sk.confirmed
          ? {
              ...sk,
              confirmed: true,
              evidenceNote: "Confirmed by student during review.",
            }
          : sk,
      ),
    );
  };

  const handleConfirmClick = () => {
    if (skills.length === 0 && courses.length === 0) {
      setValidationError("Add at least one skill or curriculum course before continuing.");
      setActiveTab(intake.cvFile ? "skills" : "courses");
      return;
    }
    if (hasEmptySkillName) {
      setValidationError("Please fill in or remove any blank skill rows before continuing.");
      setActiveTab("skills");
      return;
    }
    onConfirm();
  };

  const renderEntryEditor = (
    items: ProfileEntry[],
    setItems: React.Dispatch<React.SetStateAction<ProfileEntry[]>>,
    addLabel: string,
    titlePlaceholder: string,
    subtitlePlaceholder: string,
    detailPlaceholder: string,
  ) => (
    <div className="space-y-3">
      {items.map((item) => (
        <div
          key={item.id}
          className="rounded-[12px] p-4 space-y-2.5 border"
          style={{
            backgroundColor: "var(--color-fog)",
            borderColor: "var(--color-mist)",
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              value={item.title}
              placeholder={titlePlaceholder}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((x) => (x.id === item.id ? { ...x, title: e.target.value } : x)),
                )
              }
              className="sm:col-span-6 rounded-[12px] px-3 py-2 text-sm font-semibold border focus:outline-none focus:border-[var(--color-ember)]"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
                color: "var(--color-ink)",
              }}
            />
            <input
              type="text"
              value={item.subtitle}
              placeholder={subtitlePlaceholder}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((x) => (x.id === item.id ? { ...x, subtitle: e.target.value } : x)),
                )
              }
              className="sm:col-span-5 rounded-[12px] px-3 py-2 text-xs border focus:outline-none focus:border-[var(--color-ember)]"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
                color: "var(--color-ink)",
              }}
            />
            <button
              type="button"
              onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
              className="sm:col-span-1 text-xs font-medium rounded-[12px] px-2 py-2 transition-colors cursor-pointer hover:underline"
              style={{ color: "var(--color-graphite)" }}
            >
              Remove
            </button>
          </div>
          <input
            type="text"
            value={item.detail}
            placeholder={detailPlaceholder}
            onChange={(e) =>
              setItems((prev) =>
                prev.map((x) => (x.id === item.id ? { ...x, detail: e.target.value } : x)),
              )
            }
            className="w-full rounded-[12px] px-3 py-2 text-xs border focus:outline-none focus:border-[var(--color-ember)]"
            style={{
              backgroundColor: "var(--color-paper)",
              borderColor: "var(--color-mist)",
              color: "var(--color-ink)",
            }}
          />
        </div>
      ))}

      <button
        type="button"
        onClick={() =>
          setItems((prev) => [
            ...prev,
            { id: `entry-${Date.now()}`, title: "", subtitle: "", detail: "" },
          ])
        }
        className="text-xs font-semibold px-3.5 py-2 rounded-[12px] border transition-colors cursor-pointer"
        style={{
          backgroundColor: "var(--color-paper)",
          borderColor: "var(--color-mist)",
          color: "var(--color-ink)",
        }}
      >
        + {addLabel}
      </button>
    </div>
  );

  return (
    <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-fog)" }}>
      <WorkspaceStepper
        currentStep={2}
        onNavigateStep={onNavigateStep}
        onBackHome={onBackHome}
        curriculumOnly={isCurriculumOnly}
      />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-[1100px] mx-auto px-5 sm:px-8 space-y-6">
          {/* Header */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
              Step 02 · Confirmation
            </p>
            <h1
              className="text-3xl sm:text-4xl font-semibold leading-[1.15]"
              style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}
            >
              {isCurriculumOnly ? "Confirm Extracted Courses" : "Confirm Your Profile & Courses"}
            </h1>
            <p className="text-base leading-relaxed max-w-[66ch]" style={{ color: "var(--color-graphite)" }}>
              {intake.cvFile ? (
                <>
                  Review extracted items from <strong style={{ color: "var(--color-ink)" }}>{intake.cvFile.name}</strong>.
                  Link a project for <strong style={{ color: "var(--color-ink)" }}>High</strong> confidence,
                  or confirm CV mentions to move them to <strong style={{ color: "var(--color-ink)" }}>Medium</strong>.
                </>
              ) : (
                <>
                  Review extracted courses from{" "}
                  <strong style={{ color: "var(--color-ink)" }}>{intake.curriculumFile?.name ?? "your curriculum"}</strong>.
                  Curriculum-only mode compares your programme against live job postings in Step 3.
                </>
              )}
            </p>
          </div>

          {sampleNotice && (
            <div
              role="status"
              className="rounded-[12px] px-4 py-3 border text-xs font-medium"
              style={{
                backgroundColor: "var(--color-fog)",
                borderColor: "var(--color-ink)",
                color: "var(--color-ink)",
              }}
            >
              {sampleNotice}
            </div>
          )}

          {!(intake.cvFile?.isSample || intake.curriculumFile?.isSample) && extractionNotice && (
            <div
              className="rounded-[12px] px-4 py-3 border text-xs"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
                color: "var(--color-graphite)",
              }}
            >
              {extractionNotice}
            </div>
          )}

          {/* Extracted Profile & Coursework Editor */}
          <section
            className="rounded-[12px] p-6 sm:p-8 space-y-5 border"
            style={{
              backgroundColor: "var(--color-paper)",
              borderColor: "var(--color-mist)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold" style={{ color: "var(--color-ink)" }}>
                {isCurriculumOnly ? "Extracted Curriculum Courses" : "Extracted Profile Editor"}
              </h2>

              {!isCurriculumOnly && (
              <div
                role="tablist"
                aria-label="Profile and curriculum sections"
                className="inline-flex flex-wrap rounded-[12px] p-1 gap-1 border"
                style={{
                  backgroundColor: "var(--color-fog)",
                  borderColor: "var(--color-mist)",
                }}
              >
                {(
                  [
                    { id: "skills", label: `Skills (${skills.length})` },
                    { id: "education", label: `Education (${education.length})` },
                    { id: "projects", label: `Projects (${projects.length})` },
                    { id: "experience", label: `Experience (${experience.length})` },
                    ...(intake.curriculumFile
                      ? [{ id: "courses", label: `Courses (${courses.length})` } as const]
                      : []),
                  ] as const
                ).map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.id)}
                      className="px-3 py-1.5 rounded-[6px] text-xs font-semibold transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active ? "var(--color-carbon)" : "transparent",
                        color: active ? "var(--color-on-action)" : "var(--color-graphite)",
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              )}
            </div>

            {activeTab === "skills" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs" style={{ color: "var(--color-pewter)" }}>
                    Confidence rule: Project-linked = High · Confirmed / Self-assessed = Medium · CV-only = Low
                  </span>
                  {unconfirmedCount > 0 && (
                    <button
                      type="button"
                      onClick={confirmAllCvSkills}
                      className="text-xs font-semibold underline underline-offset-2 cursor-pointer"
                      style={{ color: "var(--color-ember)" }}
                    >
                      Confirm all CV mentions ({unconfirmedCount})
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {skills.map((sk) => {
                    const confidence = deriveSkillConfidence(sk);
                    const conf = CONFIDENCE_STYLE[confidence];
                    return (
                      <div
                        key={sk.id}
                        className="rounded-[12px] p-3.5 space-y-2.5 border"
                        style={{
                          backgroundColor: "var(--color-fog)",
                          borderColor:
                            sk.name.trim() === "" ? "var(--color-ember)" : "var(--color-mist)",
                        }}
                      >
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                          <input
                            type="text"
                            value={sk.name}
                            placeholder="Skill name (required)"
                            aria-label="Skill name"
                            onChange={(e) => updateSkill(sk.id, { name: e.target.value })}
                            className="md:col-span-4 rounded-[12px] px-3 py-2 text-sm font-medium border focus:outline-none focus:border-[var(--color-ember)]"
                            style={{
                              backgroundColor: "var(--color-paper)",
                              borderColor: "var(--color-mist)",
                              color: "var(--color-ink)",
                            }}
                          />

                          <select
                            value={sk.level}
                            aria-label="Skill level"
                            onChange={(e) =>
                              updateSkill(sk.id, { level: e.target.value as SkillLevel })
                            }
                            className="md:col-span-2 rounded-[12px] px-2.5 py-2 text-xs border focus:outline-none focus:border-[var(--color-ember)]"
                            style={{
                              backgroundColor: "var(--color-paper)",
                              borderColor: "var(--color-mist)",
                              color: "var(--color-ink)",
                            }}
                          >
                            <option value="Beginner">Beginner</option>
                            <option value="Intermediate">Intermediate</option>
                            <option value="Advanced">Advanced</option>
                          </select>

                          <select
                            value={sk.evidenceType}
                            aria-label="Evidence type"
                            onChange={(e) => {
                              const nextType = e.target.value as EvidenceType;
                              updateSkill(sk.id, {
                                evidenceType: nextType,
                                confirmed: nextType !== "CV mention",
                                linkedProjectId:
                                  nextType === "Project evidence"
                                    ? sk.linkedProjectId ?? projects[0]?.id
                                    : undefined,
                              });
                            }}
                            className="md:col-span-3 rounded-[12px] px-2.5 py-2 text-xs border focus:outline-none focus:border-[var(--color-ember)]"
                            style={{
                              backgroundColor: "var(--color-paper)",
                              borderColor: "var(--color-mist)",
                              color: "var(--color-ink)",
                            }}
                          >
                            <option value="CV mention">CV mention</option>
                            <option value="Project evidence">Project evidence</option>
                            <option value="Self-assessed">Self-assessed</option>
                          </select>

                          <div className="md:col-span-2">
                            <span
                              className="inline-block text-[11px] font-semibold px-2.5 py-1 rounded-[6px]"
                              style={{ backgroundColor: conf.bg, color: conf.ink }}
                            >
                              {conf.label}
                            </span>
                          </div>

                          <div className="md:col-span-1 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setValidationError(null);
                                onUpdateSkills((prev) => prev.filter((item) => item.id !== sk.id));
                              }}
                              className="text-xs font-medium cursor-pointer hover:underline"
                              style={{ color: "var(--color-graphite)" }}
                            >
                              Remove
                            </button>
                          </div>
                        </div>

                        {/* Evidence Note + Project Link Control */}
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span style={{ color: "var(--color-graphite)" }}>
                            Evidence: {sk.evidenceNote}
                          </span>
                          {sk.evidenceType === "Project evidence" && projects.length > 0 && (
                            <label className="inline-flex items-center gap-2">
                              <span style={{ color: "var(--color-pewter)" }}>Linked project:</span>
                              <select
                                value={sk.linkedProjectId ?? ""}
                                onChange={(e) =>
                                  updateSkill(sk.id, {
                                    linkedProjectId: e.target.value || undefined,
                                    confirmed: true,
                                  })
                                }
                                className="rounded-[6px] px-2 py-1 text-xs border"
                                style={{
                                  backgroundColor: "var(--color-paper)",
                                  borderColor: "var(--color-mist)",
                                  color: "var(--color-ink)",
                                }}
                              >
                                <option value="">None</option>
                                {projects.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.title || "Untitled Project"}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={addSkill}
                  className="text-xs font-semibold px-3.5 py-2 rounded-[12px] border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: "var(--color-paper)",
                    borderColor: "var(--color-mist)",
                    color: "var(--color-ink)",
                  }}
                >
                  + Add Skill
                </button>
              </div>
            )}

            {activeTab === "education" &&
              renderEntryEditor(
                education,
                onUpdateEducation,
                "Add Education",
                "Degree / Programme",
                "University & Graduation Year",
                "Relevant coursework or focus",
              )}

            {activeTab === "projects" &&
              renderEntryEditor(
                projects,
                onUpdateProjects,
                "Add Project",
                "Project Name",
                "Tools / Skills used",
                "Brief description or GitHub link",
              )}

            {activeTab === "experience" &&
              renderEntryEditor(
                experience,
                onUpdateExperience,
                "Add Experience",
                "Role / Position",
                "Organization & Dates",
                "Key responsibilities or outcomes",
              )}

            {activeTab === "courses" && intake.curriculumFile && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <p className="text-xs" style={{ color: "var(--color-graphite)" }}>
                    Extracted from{" "}
                    <strong style={{ color: "var(--color-ink)" }}>{intake.curriculumFile.name}</strong>.
                    The upload is read as <strong style={{ color: "var(--color-ink)" }}>course title + year only</strong>.
                    Correct either before mapping runs.
                  </p>
                  <p className="text-[11px] leading-relaxed" style={{ color: "var(--color-pewter)" }}>
                    No descriptions or learning outcomes are required. Title matches are labelled with a
                    confidence level and are never treated as proof that a skill is taught in depth.
                  </p>
                </div>

                <div className="space-y-2.5">
                  {courses.map((course) => (
                    <div
                      key={course.id}
                      className="rounded-[12px] p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center border"
                      style={{
                        backgroundColor: "var(--color-fog)",
                        borderColor: "var(--color-mist)",
                      }}
                    >
                      <input
                        type="text"
                        value={course.courseName}
                        placeholder="Course title"
                        aria-label="Course title"
                        onChange={(e) =>
                          onUpdateCourses((prev) =>
                            prev.map((c) =>
                              c.id === course.id ? { ...c, courseName: e.target.value } : c,
                            ),
                          )
                        }
                        className="lg:col-span-8 rounded-[12px] px-3 py-2 text-xs font-semibold border focus:outline-none focus:border-[var(--color-ember)]"
                        style={{
                          backgroundColor: "var(--color-paper)",
                          borderColor: "var(--color-mist)",
                          color: "var(--color-ink)",
                        }}
                      />
                      <select
                        value={course.year ?? ""}
                        aria-label="Course year"
                        onChange={(e) =>
                          onUpdateCourses((prev) =>
                            prev.map((c) =>
                              c.id === course.id
                                ? { ...c, year: (e.target.value || null) as CourseItem["year"] }
                                : c,
                            ),
                          )
                        }
                        className="lg:col-span-2 rounded-[12px] px-2.5 py-2 text-xs tabular-nums border focus:outline-none focus:border-[var(--color-ember)] cursor-pointer"
                        style={{
                          backgroundColor: "var(--color-paper)",
                          borderColor: "var(--color-mist)",
                          color: "var(--color-ink)",
                        }}
                      >
                        <option value="">Select year</option>
                        {Array.from({ length: 8 }, (_, index) => `Year ${index + 1}`).map((year) => (
                          <option key={year} value={year}>
                            {year}
                          </option>
                        ))}
                      </select>
                      <div className="lg:col-span-2 flex items-center justify-end gap-2">
                        {course.sourcePage && (
                          <span
                            className="text-[10px] truncate max-w-[90px]"
                            title={`Audit source: ${course.sourcePage}`}
                            style={{ color: "var(--color-pewter)" }}
                          >
                            {course.sourcePage}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateCourses((prev) => prev.filter((c) => c.id !== course.id))
                          }
                          className="text-xs font-medium cursor-pointer hover:underline"
                          style={{ color: "var(--color-graphite)" }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onUpdateCourses((prev) => [
                      ...prev,
                      {
                        id: `crs-${Date.now()}`,
                        courseName: "",
                        year: intake.studyYear,
                      },
                    ])
                  }
                  className="text-xs font-semibold px-3.5 py-2 rounded-[12px] border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: "var(--color-paper)",
                    borderColor: "var(--color-mist)",
                    color: "var(--color-ink)",
                  }}
                >
                  + Add Course
                </button>
              </div>
            )}
          </section>

          {!intake.curriculumFile && (
            <div
              className="rounded-[12px] px-5 py-4 border text-xs flex flex-wrap items-center justify-between gap-2"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
                color: "var(--color-graphite)",
              }}
            >
              <span>No curriculum uploaded. Analysis will run using your CV skills only.</span>
              <button
                type="button"
                onClick={() => onNavigateStep(1)}
                className="font-semibold underline underline-offset-2 cursor-pointer"
                style={{ color: "var(--color-ember)" }}
              >
                Add curriculum in Step 1
              </button>
            </div>
          )}

          {validationError && (
            <p role="alert" className="text-xs font-semibold" style={{ color: "var(--color-ember)" }}>
              {validationError}
            </p>
          )}

          {/* Primary Action Bar */}
          <div
            className="rounded-[12px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border"
            style={{
              backgroundColor: "var(--color-paper)",
              borderColor: "var(--color-mist)",
            }}
          >
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateStep(1)}
                className="px-4 py-2.5 text-sm font-medium rounded-[12px] border transition-colors cursor-pointer"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                  color: "var(--color-ink)",
                }}
              >
                Back to Intake
              </button>
              {!isCurriculumOnly && onDeleteCvData && (
                <button
                  type="button"
                  onClick={() => void onDeleteCvData()}
                  disabled={confirmBusy}
                  className="px-4 py-2.5 text-xs font-semibold rounded-[12px] border transition-colors cursor-pointer"
                  style={{
                    backgroundColor: "var(--color-danger-50)",
                    borderColor: "var(--color-danger-100)",
                    color: "var(--color-danger)",
                  }}
                >
                  Delete CV data
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleConfirmClick}
              disabled={confirmBusy}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-[12px] transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              style={{
                backgroundColor: "var(--color-action)",
                color: "var(--color-on-action)",
              }}
            >
              <span>{confirmBusy ? "Saving profile…" : "Next"}</span>
              {!confirmBusy && (
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path
                    d="M3 7h8M7.5 3.5 11 7l-3.5 3.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>
          </div>
          {confirmError && <p role="alert" className="mt-3 text-sm font-medium" style={{ color: "var(--color-danger)" }}>{confirmError}</p>}
        </div>
      </main>
    </div>
  );
}
