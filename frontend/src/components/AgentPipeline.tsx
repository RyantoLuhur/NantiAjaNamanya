import { AGENT_PIPELINE } from "../data/previewData";

export function AgentPipeline() {
  return (
    <section
      id="how-it-works"
      className="py-16 sm:py-20 border-t"
      style={{ borderColor: "var(--border-hairline)" }}
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Sticky Summary */}
          <div className="lg:col-span-4 space-y-3">
            <h2
              className="text-2xl sm:text-3xl font-semibold tracking-tight"
              style={{ color: "var(--ink-primary)" }}
            >
              Five specialized agents. Zero guessed numbers.
            </h2>
            <p className="text-sm sm:text-base leading-relaxed max-w-[40ch]" style={{ color: "var(--ink-secondary)" }}>
              Language models handle unstructured text and reasoning. Python handles every match
              score, demand percentage, and link verification check.
            </p>
          </div>

          {/* Right Numbered Ledger List */}
          <div
            className="lg:col-span-8 divide-y border-t border-b"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            {AGENT_PIPELINE.map((agent, index) => (
              <div
                key={agent.name}
                className="py-5 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-6 items-baseline"
                style={{ borderColor: "var(--border-hairline)" }}
              >
                <div className="sm:col-span-4 flex items-baseline gap-3">
                  <span
                    className="text-xs font-semibold tabular-nums"
                    style={{ color: "var(--accent-ink)" }}
                  >
                    0{index + 1}
                  </span>
                  <h3 className="text-base font-semibold" style={{ color: "var(--ink-primary)" }}>
                    {agent.name}
                  </h3>
                </div>
                <div className="sm:col-span-8 space-y-1">
                  <p className="text-sm leading-relaxed" style={{ color: "var(--ink-secondary)" }}>
                    {agent.role}
                  </p>
                  <p className="text-xs font-medium" style={{ color: "var(--ink-muted)" }}>
                    Guardrail: {agent.rule}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
