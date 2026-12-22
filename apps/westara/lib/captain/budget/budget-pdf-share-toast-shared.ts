/**
 * Map budget PDF share results → toast intent.
 * Structural typing only — no React, no jsPDF.
 */

import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  type ReportPdfToastCopy,
  reportPdfToastForResult,
} from "@/lib/captain/reports/pdf/report-pdf-ui-shared";

/** Share-specific copy layered on report PDF toast copy. */
export type BudgetPdfShareToastCopy = ReportPdfToastCopy & {
  pdfShared: string;
  pdfShareFailed: string;
};

/**
 * Discriminated outcomes for native PDF share (no download fallback).
 * Matches {@link import("@/lib/captain/budget/budget-report-pdf").BudgetReportShareResult}.
 */
export type BudgetPdfShareLikeResult =
  | { ok: true; delivery: "shared" }
  | { ok: true; build?: unknown; meta?: unknown }
  | { ok: false; aborted: true }
  | { ok: false; code: "share_unsupported" | "share_failed"; cause?: unknown }
  | ReportPdfResult;

export type BudgetPdfShareToast =
  | { type: "success"; message: string }
  | { type: "error"; message: string }
  | { type: "silent" };

/**
 * Resolve toast text for a share-PDF result.
 * Silent on user abort; share-code failures use shareFailed; PDF build failures reuse report mapping.
 */
export function budgetPdfShareToastForResult(
  result: BudgetPdfShareLikeResult,
  copy: BudgetPdfShareToastCopy,
): BudgetPdfShareToast {
  if (result.ok) {
    if ("delivery" in result && result.delivery === "shared") {
      return { type: "success", message: copy.pdfShared };
    }
    // Unexpected ok without delivery — treat as quiet success (no toast).
    return { type: "silent" };
  }

  if ("aborted" in result && result.aborted) {
    return { type: "silent" };
  }

  if ("code" in result && result.code != null) {
    return { type: "error", message: copy.pdfShareFailed };
  }

  if ("error" in result) {
    const toastMsg = reportPdfToastForResult(result, copy);
    return { type: "error", message: toastMsg.message };
  }

  return { type: "error", message: copy.pdfShareFailed };
}
