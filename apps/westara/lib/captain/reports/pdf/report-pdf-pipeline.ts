/**
 * Shared build/export pipeline for report PDFs.
 *
 * - Times the build
 * - Logs success / failure with structured meta (logger is client-safe)
 * - Never throws for expected empty/invalid input when using safe* helpers
 * - Download is isolated so render success ≠ download success
 */

import {
  type ReportPdfKind,
  type ReportPdfMeta,
  type ReportPdfResult,
  reportPdfErrorToLogMeta,
  reportPdfFail,
  reportPdfOk,
} from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  downloadReportPdfBlob,
  type ReportPdfBuild,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import { logger } from "@/lib/logger";

export type ReportPdfBuildContext = {
  kind: ReportPdfKind;
  locale: string;
  rowCount: number;
  truncated?: boolean;
};

/**
 * Run a PDF builder, attach timing/meta, log outcome.
 * Builder may throw — caught as `render_failed`.
 * Prefer builders that already return ReportPdfResult (then use {@link finalizeReportPdfResult}).
 */
export async function runReportPdfBuild(
  context: ReportPdfBuildContext,
  build: () => Promise<ReportPdfBuild>,
  options?: { pageCount?: number },
): Promise<ReportPdfResult> {
  const started = performance.now();
  try {
    const built = await build();
    if (!built?.blob || built.byteLength <= 0 || !built.filename?.trim()) {
      const failure = reportPdfFail(
        "render_failed",
        "PDF builder returned empty output",
        {
          kind: context.kind,
          details: {
            hasBlob: Boolean(built?.blob),
            byteLength: built?.byteLength,
            filename: built?.filename,
          },
        },
      );
      logReportPdfFailure(failure.error, started);
      return failure;
    }

    // Sanity: PDF magic bytes
    const head = new Uint8Array(await built.blob.slice(0, 5).arrayBuffer());
    const magic = String.fromCharCode(...head);
    if (magic !== "%PDF-") {
      const failure = reportPdfFail(
        "render_failed",
        "PDF output missing %PDF- header",
        {
          kind: context.kind,
          details: { magic, byteLength: built.byteLength },
        },
      );
      logReportPdfFailure(failure.error, started);
      return failure;
    }

    const durationMs = Math.round(performance.now() - started);
    const meta: ReportPdfMeta = {
      kind: context.kind,
      filename: built.filename,
      byteLength: built.byteLength,
      durationMs,
      rowCount: context.rowCount,
      pageCount: options?.pageCount,
      truncated: context.truncated,
      locale: context.locale,
    };
    logger.info("report.pdf.build.ok", {
      kind: meta.kind,
      filename: meta.filename,
      byteLength: meta.byteLength,
      durationMs: meta.durationMs,
      rowCount: meta.rowCount,
      truncated: meta.truncated ?? false,
      locale: meta.locale,
    });
    return reportPdfOk(built, meta);
  } catch (cause) {
    const failure = reportPdfFail(
      "render_failed",
      cause instanceof Error ? cause.message : "PDF render failed",
      { kind: context.kind, cause, details: { rowCount: context.rowCount } },
    );
    logReportPdfFailure(failure.error, started);
    return failure;
  }
}

/** When the builder already produced a Result (validation + render). */
export function finalizeReportPdfResult(
  result: ReportPdfResult,
  startedMs: number,
): ReportPdfResult {
  if (!result.ok) {
    logReportPdfFailure(result.error, startedMs);
    return result;
  }
  const durationMs = Math.round(performance.now() - startedMs);
  const meta = { ...result.meta, durationMs };
  logger.info("report.pdf.build.ok", {
    kind: meta.kind,
    filename: meta.filename,
    byteLength: meta.byteLength,
    durationMs: meta.durationMs,
    rowCount: meta.rowCount,
    truncated: meta.truncated ?? false,
    locale: meta.locale,
  });
  return { ok: true, build: result.build, meta };
}

export function exportReportPdfBuild(result: ReportPdfResult): ReportPdfResult {
  if (!result.ok) return result;
  try {
    downloadReportPdfBlob(result.build.blob, result.build.filename);
    logger.info("report.pdf.download.ok", {
      kind: result.meta.kind,
      filename: result.meta.filename,
      byteLength: result.meta.byteLength,
    });
    return result;
  } catch (cause) {
    const failure = reportPdfFail(
      "download_failed",
      cause instanceof Error ? cause.message : "PDF download failed",
      { kind: result.meta.kind, cause },
    );
    logger.error(
      "report.pdf.download.failed",
      reportPdfErrorToLogMeta(failure.error),
    );
    return failure;
  }
}

function logReportPdfFailure(
  error: import("@/lib/captain/reports/pdf/report-pdf-result-shared").ReportPdfError,
  startedMs: number,
): void {
  logger.error("report.pdf.build.failed", {
    ...reportPdfErrorToLogMeta(error),
    durationMs: Math.round(performance.now() - startedMs),
  });
}

/**
 * Dev-only helper: attach build meta to `window` for console inspection.
 * No-op in production builds.
 */
export function reportPdfAttachDebugMeta(meta: ReportPdfMeta): void {
  if (process.env.NODE_ENV === "production") return;
  if (typeof window === "undefined") return;
  const w = window as Window & {
    __westaraReportPdfLast?: ReportPdfMeta;
  };
  w.__westaraReportPdfLast = meta;
}
