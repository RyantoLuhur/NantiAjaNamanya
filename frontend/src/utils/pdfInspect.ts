export interface PdfInspectionResult {
  validHeader: boolean;
  pageCount: number | null;
  hasExtractableText: boolean;
  detectedSignals: string[];
}

const CV_KEYWORDS = ["education", "experience", "skills", "project"];
const CURRICULUM_KEYWORDS = ["course", "semester", "credit", "outcome", "module"];

export async function inspectPdfFile(
  file: File,
  kind: "cv" | "curriculum",
): Promise<PdfInspectionResult> {
  const buffer = await file.slice(0, 1_500_000).arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder("latin1");
  const text = decoder.decode(bytes);

  const validHeader = text.startsWith("%PDF-");
  if (!validHeader) {
    return {
      validHeader: false,
      pageCount: null,
      hasExtractableText: false,
      detectedSignals: [],
    };
  }

  // Count /Type /Page objects (excluding /Type /Pages)
  const pageMatches = text.match(/\/Type\s*\/Page(?!s)\b/g);
  const pageCount = pageMatches && pageMatches.length > 0 ? pageMatches.length : 1;

  // Heuristic for text-extractable PDF vs scanned image-only PDF
  const hasFont = /\/Font\b/.test(text);
  const hasTextOps = /\bBT\b[\s\S]{0,400}\b(Tj|TJ)\b/.test(text);
  const hasExtractableText = hasFont || hasTextOps;

  const lower = text.toLowerCase();
  const keywords = kind === "cv" ? CV_KEYWORDS : CURRICULUM_KEYWORDS;
  const detectedSignals = keywords
    .filter((kw) => lower.includes(kw))
    .map((kw) => kw.charAt(0).toUpperCase() + kw.slice(1));

  return {
    validHeader: true,
    pageCount,
    hasExtractableText,
    detectedSignals,
  };
}
