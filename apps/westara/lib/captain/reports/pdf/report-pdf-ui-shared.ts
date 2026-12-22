/**
 * Map structured PDF results → user-facing toast messages.
 * Keeps panels free of error-code switches.
 */

import type {
  ReportPdfErrorCode,
  ReportPdfResult,
} from "@/lib/captain/reports/pdf/report-pdf-result-shared";

export type ReportPdfToastCopy = {
  nothingToExport: string;
  pdfDownloaded: string;
  pdfFailed: string;
};

/**
 * Resolve toast text for a PDF export result.
 * Returns null when the caller should stay silent (none today).
 */
export function reportPdfToastForResult(
  result: ReportPdfResult,
  copy: ReportPdfToastCopy,
): { type: "success" | "error"; message: string } {
  if (result.ok) {
    return { type: "success", message: copy.pdfDownloaded };
  }
  return {
    type: "error",
    message: userMessageForPdfCode(result.error.code, copy),
  };
}

export function userMessageForPdfCode(
  code: ReportPdfErrorCode,
  copy: ReportPdfToastCopy,
): string {
  switch (code) {
    case "empty_rows":
      return copy.nothingToExport;
    case "invalid_input":
    case "invalid_labels":
    case "invalid_locale":
    case "render_failed":
    case "download_failed":
    case "unsupported_kind":
      return copy.pdfFailed;
  }
}
