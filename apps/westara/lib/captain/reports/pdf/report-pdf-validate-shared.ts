/** Input guards for report PDFs — pure, unit-tested. */

import {
  type ReportPdfError,
  type ReportPdfFailure,
  type ReportPdfKind,
  reportPdfFail,
} from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import type { ReportPdfChromeLabels } from "@/lib/captain/reports/pdf/report-pdf-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const LOCALE_SET = new Set<string>(CAPTAIN_LOCALES);

const REQUIRED_CHROME_KEYS: Array<keyof ReportPdfChromeLabels> = [
  "brand",
  "confidential",
  "personalData",
  "generatedTemplate",
  "footer",
  "footerSecondary",
  "pageOf",
  "showingOf",
  "truncatedCsvHint",
  "refTemplate",
];

export function isCaptainLocaleValue(value: unknown): value is CaptainLocale {
  return typeof value === "string" && LOCALE_SET.has(value);
}

export function validateReportPdfChromeLabels(
  labels: unknown,
  kind: ReportPdfKind,
): ReportPdfFailure | null {
  if (!labels || typeof labels !== "object") {
    return reportPdfFail("invalid_labels", "PDF labels object is missing", {
      kind,
    });
  }
  const record = labels as Record<string, unknown>;
  const missing: string[] = [];
  for (const key of REQUIRED_CHROME_KEYS) {
    const value = record[key];
    if (typeof value !== "string" || value.trim().length === 0) {
      missing.push(key);
    }
  }
  if (missing.length > 0) {
    return reportPdfFail("invalid_labels", "PDF chrome labels incomplete", {
      kind,
      details: { missing },
    });
  }
  return null;
}

export function validateReportPdfLocale(
  locale: unknown,
  kind: ReportPdfKind,
): ReportPdfFailure | null {
  if (!isCaptainLocaleValue(locale)) {
    return reportPdfFail("invalid_locale", "Invalid captain locale for PDF", {
      kind,
      details: { locale },
    });
  }
  return null;
}

export function validateNonEmptyRows(
  rowCount: number,
  kind: ReportPdfKind,
  emptyMessage: string,
): ReportPdfFailure | null {
  if (!Number.isFinite(rowCount) || rowCount <= 0) {
    return reportPdfFail("empty_rows", emptyMessage, {
      kind,
      details: { rowCount },
    });
  }
  return null;
}

/** Require non-empty string fields on a label bag (report-specific keys). */
export function validateRequiredLabelKeys(
  labels: Record<string, unknown>,
  keys: string[],
  kind: ReportPdfKind,
): ReportPdfFailure | null {
  const missing = keys.filter((key) => {
    const value = labels[key];
    return typeof value !== "string" || value.trim().length === 0;
  });
  if (missing.length > 0) {
    return reportPdfFail("invalid_labels", "PDF labels missing required keys", {
      kind,
      details: { missing },
    });
  }
  return null;
}

export function firstValidationFailure(
  ...failures: Array<ReportPdfFailure | null>
): ReportPdfFailure | null {
  for (const failure of failures) {
    if (failure) return failure;
  }
  return null;
}

export type ReportPdfErrorLike = ReportPdfError;
