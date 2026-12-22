/**
 * Structured results + errors for report PDFs.
 * Client-safe — no React, no server-only.
 *
 * Every build/export path should return {@link ReportPdfResult} so UI can
 * toast by code, and logs can include kind / duration without string matching.
 */

import type { ReportPdfBuild } from "@/lib/captain/reports/pdf/report-pdf-shared";

/** Stable machine codes — never localize these; map to copy in UI. */
export const REPORT_PDF_ERROR_CODES = [
  "empty_rows",
  "invalid_input",
  "invalid_labels",
  "invalid_locale",
  "render_failed",
  "download_failed",
  "unsupported_kind",
] as const;

export type ReportPdfErrorCode = (typeof REPORT_PDF_ERROR_CODES)[number];

export const REPORT_PDF_KINDS = [
  "year_end_aum",
  "closed",
  "dividends",
  "realized",
  "household_snapshot",
  "intelligence",
  "fleet",
  "accounts",
  "budget",
  "budget_actuals",
  "account_statement",
] as const;

export type ReportPdfKind = (typeof REPORT_PDF_KINDS)[number];

export type ReportPdfError = {
  code: ReportPdfErrorCode;
  /** English developer message — not user-facing. */
  message: string;
  kind?: ReportPdfKind;
  /** Extra context for logs / support (no PII balances required). */
  details?: Record<string, unknown>;
  cause?: unknown;
};

export type ReportPdfMeta = {
  kind: ReportPdfKind;
  filename: string;
  byteLength: number;
  durationMs: number;
  rowCount: number;
  pageCount?: number;
  truncated?: boolean;
  locale: string;
};

export type ReportPdfSuccess = {
  ok: true;
  build: ReportPdfBuild;
  meta: ReportPdfMeta;
};

export type ReportPdfFailure = {
  ok: false;
  error: ReportPdfError;
};

export type ReportPdfResult = ReportPdfSuccess | ReportPdfFailure;

export function reportPdfOk(
  build: ReportPdfBuild,
  meta: ReportPdfMeta,
): ReportPdfSuccess {
  return { ok: true, build, meta };
}

export function reportPdfFail(
  code: ReportPdfErrorCode,
  message: string,
  options?: {
    kind?: ReportPdfKind;
    details?: Record<string, unknown>;
    cause?: unknown;
  },
): ReportPdfFailure {
  return {
    ok: false,
    error: {
      code,
      message,
      kind: options?.kind,
      details: options?.details,
      cause: options?.cause,
    },
  };
}

export function isReportPdfErrorCode(
  value: unknown,
): value is ReportPdfErrorCode {
  return (
    typeof value === "string" &&
    (REPORT_PDF_ERROR_CODES as readonly string[]).includes(value)
  );
}

/** Extract a stable code from a thrown value (Result path preferred). */
export function reportPdfErrorCodeFromUnknown(
  error: unknown,
): ReportPdfErrorCode {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code: unknown }).code;
    if (isReportPdfErrorCode(code)) return code;
  }
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("empty") || msg.includes("no ")) return "empty_rows";
    if (msg.includes("label")) return "invalid_labels";
    if (msg.includes("locale")) return "invalid_locale";
    if (msg.includes("download")) return "download_failed";
  }
  return "render_failed";
}

export function reportPdfErrorToLogMeta(
  error: ReportPdfError,
): Record<string, unknown> {
  return {
    code: error.code,
    message: error.message,
    kind: error.kind,
    details: error.details,
    cause:
      error.cause instanceof Error
        ? { name: error.cause.name, message: error.cause.message }
        : error.cause != null
          ? String(error.cause)
          : undefined,
  };
}
