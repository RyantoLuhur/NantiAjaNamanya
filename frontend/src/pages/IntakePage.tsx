import { useState, type FormEvent } from "react";
import { PdfDropzone, type SelectedPdfFile } from "../components/PdfDropzone";
import { WorkspaceStepper } from "../components/WorkspaceStepper";
import type { IntakePayload, StudyStatus, StudyYear } from "../types/assessment";

interface IntakePageProps {
  initialDemo?: boolean;
  initialData?: IntakePayload | null;
  onContinue: (payload: IntakePayload) => void;
  onBackHome: () => void;
  busy?: boolean;
  error?: string;
  requireAssessmentDetails?: boolean;
}

const SAMPLE_CV: SelectedPdfFile = {
  name: "Alex_Tan_Year3_AI_CV.pdf",
  sizeBytes: 412_000,
  isSample: true,
};

const SAMPLE_CURRICULUM: SelectedPdfFile = {
  name: "University_Curriculum_Sample.pdf",
  sizeBytes: 685_000,
  isSample: true,
};

export function IntakePage({ initialDemo = false, initialData = null, onContinue, onBackHome, busy = false, error = "", requireAssessmentDetails = false }: IntakePageProps) {
  const [cvFile, setCvFile] = useState<SelectedPdfFile | null>(
    initialData?.cvFile ?? (initialDemo ? SAMPLE_CV : null),
  );
  const [studyStatus, setStudyStatus] = useState<StudyStatus>(
    initialData?.studyStatus ?? "studying",
  );
  const [studyYear, setStudyYear] = useState<StudyYear>(initialData?.studyYear ?? "Year 3");
  const [curriculumFile, setCurriculumFile] = useState<SelectedPdfFile | null>(
    initialData?.curriculumFile ?? (initialDemo ? SAMPLE_CURRICULUM : null),
  );
  const [targetRole, setTargetRole] = useState<string>(
    initialData?.targetRole ?? (initialDemo ? "Junior AI Engineer" : ""),
  );
  const [locationPreference, setLocationPreference] = useState(initialData?.locationPreference ?? "");

  const canContinue = Boolean(cvFile) && (!requireAssessmentDetails || Boolean(targetRole.trim() && locationPreference.trim()));

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!cvFile) return;
    onContinue({
      cvFile,
      studyStatus,
      studyYear,
      curriculumFile,
      targetRole,
      locationPreference,
    });
  };

  return (
    <div className="workspace-screen min-h-screen flex flex-col" style={{ backgroundColor: "var(--color-fog)" }}>
      <WorkspaceStepper currentStep={1} onBackHome={onBackHome} />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-[1060px] mx-auto px-5 sm:px-8 space-y-6">
          {/* Header */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--color-ember)" }}>
              Step 01 · Intake
            </p>
            <h1
              className="text-3xl sm:text-4xl font-semibold leading-[1.15]"
              style={{ color: "var(--color-ink)", letterSpacing: "-0.02em" }}
            >
              Intake & Academic Context
            </h1>
            <p className="text-base leading-relaxed max-w-[58ch]" style={{ color: "var(--color-graphite)" }}>
              Upload your CV and optional university curriculum so we can match real job
              requirements across any major.
            </p>
          </div>

          {initialDemo && (
            <div
              className="rounded-[12px] px-4 py-3 flex flex-wrap items-center justify-between gap-2 border text-xs"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
                color: "var(--color-ink)",
              }}
            >
              <span>Sample student loaded. You can replace any file or edit the details below.</span>
              <button
                type="button"
                onClick={() => {
                  setCvFile(null);
                  setCurriculumFile(null);
                  setTargetRole("");
                }}
                className="font-semibold underline underline-offset-2 cursor-pointer"
                style={{ color: "var(--color-ember)" }}
              >
                Clear sample
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Side-by-Side CV + Curriculum Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              <div
                className="rounded-[12px] p-6 sm:p-7 flex flex-col justify-between gap-4 border"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <PdfDropzone
                  label="Upload CV"
                  kind="cv"
                  required
                  helperText="We extract your skills, projects, and education for your review."
                  value={cvFile}
                  onChange={setCvFile}
                />
                <p className="text-xs leading-relaxed" style={{ color: "var(--color-pewter)" }}>
                  Use synthetic CVs or consenting team-member CVs only. Processed in memory for your
                  session and never retained after deletion.
                </p>
              </div>

              <div
                className="rounded-[12px] p-6 sm:p-7 flex flex-col justify-between gap-4 border"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                }}
              >
                <PdfDropzone
                  label="University Curriculum"
                  kind="curriculum"
                  helperText="Text-based PDF. Separates future coursework from urgent gaps."
                  value={curriculumFile}
                  onChange={setCurriculumFile}
                />

                {!curriculumFile ? (
                  <div
                    className="flex items-center justify-between gap-3 rounded-[12px] px-4 py-2.5 border"
                    style={{
                      backgroundColor: "var(--color-fog)",
                      borderColor: "var(--color-mist)",
                    }}
                  >
                    <span className="text-xs" style={{ color: "var(--color-graphite)" }}>
                      No PDF handy?
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurriculumFile(SAMPLE_CURRICULUM)}
                      className="text-xs font-semibold shrink-0 underline underline-offset-2 cursor-pointer"
                      style={{ color: "var(--color-ember)" }}
                    >
                      Use Sample Curriculum
                    </button>
                  </div>
                ) : (
                  <p className="text-xs" style={{ color: "var(--color-pewter)" }}>
                    Public or authorised curriculum documents only. Course titles, years and source
                    page are stored for audit; grades and private records are never inferred.
                  </p>
                )}
              </div>
            </div>

            {/* Bottom Panel: Academic Context + Universal Target Role */}
            <div
              className="rounded-[12px] overflow-hidden border"
              style={{
                backgroundColor: "var(--color-paper)",
                borderColor: "var(--color-mist)",
              }}
            >
              {/* Readiness Progress Rail */}
              <div className="h-0.5 w-full" style={{ backgroundColor: "var(--color-fog)" }}>
                <div
                  className="h-full transition-all duration-300"
                  style={{
                    width: canContinue ? "100%" : "35%",
                    backgroundColor: "var(--color-action)",
                  }}
                />
              </div>
              <div className="p-6 sm:p-8 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                <div className="space-y-3">
                  <span className="block text-sm font-semibold" style={{ color: "var(--color-ink)" }}>
                    Academic Status
                  </span>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(
                      [
                        { id: "studying", label: "Currently Studying" },
                        { id: "graduated", label: "Graduated" },
                      ] as const
                    ).map((option) => {
                      const active = studyStatus === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setStudyStatus(option.id)}
                          className="rounded-[12px] px-3.5 py-2.5 text-sm font-medium border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
                          style={{
                            backgroundColor: active ? "var(--color-carbon)" : "var(--color-fog)",
                            borderColor: active ? "var(--color-carbon)" : "var(--color-mist)",
                            color: active ? "var(--color-on-action)" : "var(--color-ink)",
                            outlineColor: "var(--color-ember)",
                          }}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>

                  {studyStatus === "studying" && (
                    <div className="grid grid-cols-4 gap-2 pt-1">
                      {Array.from({ length: 8 }, (_, index) => `Year ${index + 1}`).map((year) => {
                        const active = studyYear === year;
                        return (
                          <button
                            key={year}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setStudyYear(year as StudyYear)}
                            className="rounded-[12px] py-2 text-xs font-semibold border transition-colors cursor-pointer"
                            style={{
                              backgroundColor: active ? "rgba(255, 255, 255, 0.07)" : "var(--color-paper)",
                              borderColor: active ? "var(--color-ember)" : "var(--color-mist)",
                              color: active ? "var(--color-ember)" : "var(--color-graphite)",
                            }}
                          >
                            {year}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <label
                      htmlFor="target-role-input"
                      className="text-sm font-semibold"
                      style={{ color: "var(--color-ink)" }}
                    >
                      Target Role
                    </label>
                    <span className="text-xs" style={{ color: "var(--color-pewter)" }}>
                    {requireAssessmentDetails ? "Required · Any major or field" : "Optional · Any major or field"}
                    </span>
                  </div>
                  <input
                    id="target-role-input"
                    type="text"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    placeholder="e.g. UX Designer, Financial Analyst, AI Engineer"
                    className="w-full rounded-[12px] px-4 py-2.5 text-sm border focus:outline-none focus:border-[var(--color-ember)]"
                    style={{
                      backgroundColor: "var(--color-paper)",
                      borderColor: "var(--color-mist)",
                      color: "var(--color-ink)",
                    }}
                  />
                  <p className="text-xs" style={{ color: "var(--color-pewter)" }}>
                    {requireAssessmentDetails ? "Role used for the live job search and assessment." : "Leave blank to let Plotos suggest matching roles from your CV."}
                  </p>
                  <label htmlFor="location-preference" className="block text-sm font-semibold pt-2" style={{ color: "var(--color-ink)" }}>
                    Search location{requireAssessmentDetails ? " · Required" : " · Optional"}
                  </label>
                  <input
                    id="location-preference"
                    type="text"
                    value={locationPreference}
                    onChange={(e) => setLocationPreference(e.target.value)}
                    placeholder="Country, city, region, worldwide, or remote"
                    className="w-full rounded-[12px] px-4 py-2.5 text-sm border focus:outline-none focus:border-[var(--color-ember)]"
                    style={{ backgroundColor: "var(--color-paper)", borderColor: "var(--color-mist)", color: "var(--color-ink)" }}
                  />
                </div>
              </div>

              {/* Submit Row */}
              <div
                className="pt-5 border-t flex flex-wrap items-center justify-between gap-3"
                style={{ borderColor: "var(--color-mist)" }}
              >
                <span
                  className="text-xs font-medium"
                  style={{ color: canContinue ? "var(--color-ink)" : "var(--color-pewter)" }}
                >
                  {canContinue
                    ? "Ready: Review and edit extracted skills in Step 2."
                    : !cvFile
                      ? "Upload your CV (PDF) to continue."
                      : "Enter a target role and search location to continue."}
                </span>
                <button
                  type="submit"
                  disabled={!canContinue || busy}
                  className="px-6 py-2.5 text-sm font-semibold rounded-[12px] transition-opacity hover:opacity-90 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    backgroundColor: "var(--color-action)",
                    color: "var(--color-on-action)",
                  }}
                >
                  {busy ? "Analyzing your files…" : "Continue to Confirmation"}
                </button>
              </div>
              {error && (
                <p role="alert" className="text-sm font-medium" style={{ color: "var(--color-danger)" }}>
                  {error}
                </p>
              )}
              </div>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
