import type {
  CoverageConfidence,
  CoverageStatus,
  GapType,
} from "../data/previewData";
import type { MarketSkillStatus } from "../types/assessment";

export type Tone = "positive" | "warning" | "danger" | "neutral" | "brand";

export const TONE_STYLE: Record<Tone, { bg: string; ink: string; border: string }> = {
  positive: {
    bg: "var(--color-positive-50)",
    ink: "var(--color-positive)",
    border: "var(--color-positive-100)",
  },
  warning: {
    bg: "var(--color-warning-50)",
    ink: "var(--color-warning)",
    border: "var(--color-warning-100)",
  },
  danger: {
    bg: "var(--color-danger-50)",
    ink: "var(--color-danger)",
    border: "var(--color-danger-100)",
  },
  neutral: {
    bg: "var(--color-fog)",
    ink: "var(--color-graphite)",
    border: "var(--color-mist)",
  },
  brand: {
    bg: "var(--color-ember-50)",
    ink: "var(--color-ember-deep)",
    border: "var(--color-ember-200)",
  },
};

export const TONE_SOLID: Record<Tone, string> = {
  positive: "var(--color-positive)",
  warning: "var(--color-warning)",
  danger: "var(--color-danger)",
  neutral: "var(--color-steel)",
  brand: "var(--color-ember)",
};

export function toneForCoverage(status: CoverageStatus): Tone {
  switch (status) {
    case "Covered":
      return "positive";
    case "Not found in the provided curriculum":
      return "danger";
    case "Unclear":
      return "warning";
    case "Scheduled for a later year":
    default:
      return "neutral";
  }
}

export function toneForCoverageConfidence(confidence: CoverageConfidence): Tone {
  if (confidence === "High") return "positive";
  if (confidence === "Medium") return "warning";
  return "danger";
}

export function toneForGapType(type: GapType): Tone {
  switch (type) {
    case "prove":
      return "warning";
    case "learn":
      return "danger";
    case "unclear":
      return "warning";
    case "scheduled":
    default:
      return "neutral";
  }
}

export function labelForGapType(type: GapType): string {
  switch (type) {
    case "prove":
      return "Needs proof";
    case "learn":
      return "Needs learning";
    case "unclear":
      return "Check coverage";
    case "scheduled":
    default:
      return "Taught later";
  }
}

export function toneForPriority(priority: "High" | "Medium" | "Low"): Tone {
  if (priority === "High") return "danger";
  if (priority === "Medium") return "warning";
  return "neutral";
}

export function toneForMarketStatus(status: MarketSkillStatus): Tone {
  switch (status) {
    case "matched":
      return "positive";
    case "prove":
      return "warning";
    case "learn":
      return "danger";
    case "scheduled":
      return "neutral";
    case "unclear":
    default:
      return "warning";
  }
}

export function StatusBadge({
  tone,
  children,
  title,
  className = "",
}: {
  tone: Tone;
  children: React.ReactNode;
  title?: string;
  className?: string;
}) {
  const style = TONE_STYLE[tone];
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-[6px] border whitespace-nowrap ${className}`}
      style={{ backgroundColor: style.bg, color: style.ink, borderColor: style.border }}
    >
      {children}
    </span>
  );
}
