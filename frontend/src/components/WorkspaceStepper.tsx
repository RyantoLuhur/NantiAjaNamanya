interface WorkspaceStepperProps {
  currentStep: 1 | 2 | 3 | 4 | 5;
  onNavigateStep?: (step: 1 | 2 | 3 | 4 | 5) => void;
  onBackHome: () => void;
}

const STEPS = [
  { num: 1, label: "Intake" },
  { num: 2, label: "Confirm" },
  { num: 3, label: "Ranked Jobs" },
  { num: 4, label: "Gaps" },
  { num: 5, label: "Roadmap" },
] as const;

export function WorkspaceStepper({ currentStep, onNavigateStep, onBackHome }: WorkspaceStepperProps) {
  const activeStep = STEPS.find((s) => s.num === currentStep) ?? STEPS[0];

  return (
    <header
      className="sticky top-0 z-30 border-b"
      style={{
        backgroundColor: "var(--color-paper)",
        borderColor: "var(--color-mist)",
      }}
    >
      <div className="max-w-[1200px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackHome}
          className="flex items-center gap-2 text-sm sm:text-base font-semibold tracking-tight cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-offset-4"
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
        </button>

        {/* Mobile Compact Stepper */}
        <div
          className="flex md:hidden items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium tabular-nums"
          style={{ backgroundColor: "rgba(255, 89, 0, 0.1)", color: "var(--color-ember)" }}
        >
          <span>Step 0{activeStep.num} / 05</span>
          <span>·</span>
          <span>{activeStep.label}</span>
        </div>

        {/* Desktop Stepper */}
        <nav aria-label="Assessment steps" className="hidden md:flex items-center gap-2">
          {STEPS.map((step, idx) => {
            const isActive = step.num === currentStep;
            const isDone = step.num < currentStep;
            const canClick = isDone && Boolean(onNavigateStep);

            return (
              <div key={step.num} className="flex items-center gap-2">
                {canClick ? (
                  <button
                    type="button"
                    onClick={() => onNavigateStep?.(step.num)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-colors cursor-pointer hover:underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{
                      color: "var(--color-ink)",
                      outlineColor: "var(--color-ember)",
                    }}
                  >
                    <span className="tabular-nums text-[11px]" style={{ color: "var(--color-pewter)" }}>
                      0{step.num}
                    </span>
                    <span>{step.label}</span>
                  </button>
                ) : (
                  <div
                    aria-current={isActive ? "step" : undefined}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium"
                    style={{
                      backgroundColor: isActive ? "rgba(255, 89, 0, 0.1)" : "transparent",
                      color: isActive ? "var(--color-ember)" : "var(--color-steel)",
                    }}
                  >
                    <span className="tabular-nums text-[11px]">0{step.num}</span>
                    <span>{step.label}</span>
                  </div>
                )}
                {idx < STEPS.length - 1 && (
                  <span className="text-xs" style={{ color: "var(--color-mist)" }} aria-hidden="true">
                    /
                  </span>
                )}
              </div>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={onBackHome}
          className="text-xs font-medium px-3.5 py-2 rounded-[12px] border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2"
          style={{
            backgroundColor: "var(--color-paper)",
            borderColor: "var(--color-mist)",
            color: "var(--color-ink)",
            outlineColor: "var(--color-ember)",
          }}
        >
          Back to Overview
        </button>
      </div>
    </header>
  );
}
