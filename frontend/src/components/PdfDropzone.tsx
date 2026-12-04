import { useId, useRef, useState, type DragEvent } from "react";
import { inspectPdfFile, type PdfInspectionResult } from "../utils/pdfInspect";

export interface SelectedPdfFile {
  name: string;
  sizeBytes: number;
  isSample?: boolean;
  inspection?: PdfInspectionResult;
  /** The underlying browser file, when the user picked a real PDF. */
  file?: File;
}

interface PdfDropzoneProps {
  label: string;
  kind?: "cv" | "curriculum";
  required?: boolean;
  helperText: string;
  maxSizeMb?: number;
  value: SelectedPdfFile | null;
  onChange: (file: SelectedPdfFile | null) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PdfDropzone({
  label,
  kind = "cv",
  required = false,
  helperText,
  maxSizeMb = 5,
  value,
  onChange,
}: PdfDropzoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validateAndSelect = async (file: File | undefined) => {
    if (!file) return;
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setError("Please upload a PDF file (.pdf).");
      return;
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      setError(`File exceeds the ${maxSizeMb} MB limit.`);
      return;
    }

    setError(null);
    setIsInspecting(true);
    try {
      const inspection = await inspectPdfFile(file, kind);
      if (!inspection.validHeader) {
        setError("Invalid PDF header. Please select a genuine .pdf document.");
        return;
      }
      onChange({ name: file.name, sizeBytes: file.size, inspection, file });
    } catch {
      onChange({ name: file.name, sizeBytes: file.size });
    } finally {
      setIsInspecting(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    void validateAndSelect(e.dataTransfer.files?.[0]);
  };

  const sampleInspection: PdfInspectionResult | undefined = value?.isSample
    ? {
        validHeader: true,
        pageCount: kind === "cv" ? 2 : 6,
        hasExtractableText: true,
        detectedSignals: kind === "cv" ? ["Education", "Skills", "Project"] : ["Course", "Semester"],
      }
    : undefined;

  const inspection = value?.inspection ?? sampleInspection;

  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor={inputId}
          className="text-sm font-semibold flex items-center gap-2"
          style={{ color: "var(--color-ink)" }}
        >
          <span>{label}</span>
          {required ? (
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded-[6px]"
              style={{ backgroundColor: "rgba(255, 255, 255, 0.07)", color: "var(--color-ember)" }}
            >
              Required
            </span>
          ) : (
            <span
              className="text-[11px] font-medium px-2 py-0.5 rounded-[6px]"
              style={{ backgroundColor: "var(--color-fog)", color: "var(--color-pewter)" }}
            >
              Optional
            </span>
          )}
        </label>
        <span className="text-xs tabular-nums" style={{ color: "var(--color-pewter)" }}>
          PDF · max {maxSizeMb} MB
        </span>
      </div>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept=".pdf,application/pdf"
        className="sr-only"
        onChange={(e) => {
          void validateAndSelect(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {value ? (
        <div
          className="rounded-[12px] p-4 space-y-3 border"
          style={{
            backgroundColor: "var(--color-fog)",
            borderColor:
              inspection && !inspection.hasExtractableText
                ? "var(--color-ember)"
                : "var(--color-mist)",
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="h-10 w-10 rounded-[12px] flex items-center justify-center shrink-0 border"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                  color: "var(--color-ember)",
                }}
                aria-hidden="true"
              >
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
                  <path d="M5.5 2.5h6l4 4v11a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M11.5 2.5v4h4" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate" style={{ color: "var(--color-ink)" }}>
                  {value.name}
                </div>
                <div className="text-xs tabular-nums" style={{ color: "var(--color-graphite)" }}>
                  {value.isSample ? "Sample loaded" : formatFileSize(value.sizeBytes)}
                  {inspection?.pageCount ? ` · ${inspection.pageCount} ${inspection.pageCount === 1 ? "page" : "pages"}` : ""}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="text-xs font-medium px-3 py-1.5 rounded-[12px] border transition-colors cursor-pointer"
                style={{
                  backgroundColor: "var(--color-paper)",
                  borderColor: "var(--color-mist)",
                  color: "var(--color-ink)",
                }}
              >
                Replace
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  onChange(null);
                }}
                className="text-xs font-medium px-2 py-1.5 rounded-[12px] transition-colors cursor-pointer hover:underline"
                style={{ color: "var(--color-graphite)" }}
              >
                Remove
              </button>
            </div>
          </div>

          {inspection && (
            <div
              className="pt-2.5 border-t flex flex-wrap items-center gap-2 text-[11px]"
              style={{ borderColor: "var(--color-mist)" }}
            >
              <span
                className="font-semibold px-2 py-0.5 rounded-[6px]"
                style={{
                  backgroundColor: inspection.hasExtractableText
                    ? "var(--color-paper)"
                    : "rgba(255, 255, 255, 0.07)",
                  color: inspection.hasExtractableText ? "var(--color-ink)" : "var(--color-ember)",
                }}
              >
                {inspection.hasExtractableText
                  ? "Text-extractable PDF"
                  : "Low text signal (may be scanned)"}
              </span>
              {inspection.detectedSignals.map((sig) => (
                <span
                  key={sig}
                  className="px-2 py-0.5 rounded-[6px] font-medium"
                  style={{ backgroundColor: "var(--color-paper)", color: "var(--color-graphite)" }}
                >
                  {sig}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className="rounded-[12px] p-6 text-center border border-dashed transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 min-h-[152px] flex flex-col items-center justify-center gap-2.5"
          style={{
            backgroundColor: isDragging ? "rgba(255, 89, 0, 0.04)" : "var(--color-fog)",
            borderColor: error
              ? "var(--color-ember)"
              : isDragging
                ? "var(--color-ember)"
                : "var(--color-mist)",
            outlineColor: "var(--color-ember)",
          }}
        >
          <div
            className="h-10 w-10 rounded-[12px] flex items-center justify-center border"
            style={{
              backgroundColor: "var(--color-paper)",
              borderColor: "var(--color-mist)",
              color: "var(--color-ember)",
            }}
            aria-hidden="true"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none">
              <path d="M10 13V4m0 0L6.5 7.5M10 4l3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M3.5 13.5v1.8A1.7 1.7 0 0 0 5.2 17h9.6a1.7 1.7 0 0 0 1.7-1.7v-1.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium" style={{ color: "var(--color-ink)" }}>
              {isInspecting ? (
                "Inspecting PDF..."
              ) : (
                <>
                  Drop your PDF here, or{" "}
                  <span className="underline underline-offset-2" style={{ color: "var(--color-ember)" }}>
                    browse files
                  </span>
                </>
              )}
            </p>
            <p className="text-xs max-w-[34ch] mx-auto" style={{ color: "var(--color-graphite)" }}>
              {helperText}
            </p>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs font-medium" style={{ color: "var(--color-ember)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
