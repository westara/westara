import { NextResponse } from "next/server";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  formatImportApiErrorForLocale,
  formatImportApiMessageForLocale,
  formatImportGateReasonForLocale,
  formatImportRateLimitErrorForLocale,
  formatImportValidationErrorForLocale,
  formatImportValidationFailedForLocale,
} from "@/lib/captain/import/import-copy-server";
import { importFormatErrorKey } from "@/lib/captain/import/import-format-error-shared";
import { parseTransactionInstrumentMappingInput } from "@/lib/captain/import/import-instrument-map-shared";
import {
  isImportFileTooLarge,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_LABEL,
} from "@/lib/captain/import/import-limits";
import { parseAcknowledgeHoldingsSyncInput } from "@/lib/captain/import/import-preview-shared";
import { parseTransactionAccountMappingInput } from "@/lib/captain/import/import-transaction-accounts-shared";
import { validateImportFile } from "@/lib/captain/import/import-validation";
import {
  buildWorkbookImportPreview,
  enqueueImportWorkbookJob,
  getImportJobStatusForUser,
  loadImportPreviewDedupOptions,
} from "@/lib/captain/import/import-workbook-service";
import { EntitlementError } from "@/lib/entitlements/access";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";
import { isRateLimitExceededError } from "@/lib/rate-limit";

/** Multipart boundaries + other form fields on top of the file itself. */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

function fileTooLargeResponse(
  locale: Awaited<ReturnType<typeof resolveRequestLocale>>,
  requestId: string,
) {
  return NextResponse.json(
    {
      error: formatImportApiErrorForLocale(locale, "fileTooLarge", {
        limit: MAX_IMPORT_LABEL,
      }),
      code: "FILE_TOO_LARGE",
      requestId,
    },
    { status: 413 },
  );
}

function declaredBodyTooLarge(request: Request): boolean {
  const declared = Number(request.headers.get("content-length"));
  return (
    Number.isFinite(declared) &&
    declared > MAX_IMPORT_BYTES + MULTIPART_OVERHEAD_BYTES
  );
}

/**
 * POST /api/import
 * - ?mode=preview — parse only, return counts + validation
 * - default — queue import job (background persist), return jobId for polling
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const locale = await resolveRequestLocale();
  const previewOnly =
    new URL(request.url).searchParams.get("mode") === "preview";

  if (declaredBodyTooLarge(request)) {
    return fileTooLargeResponse(locale, requestId);
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      {
        error: formatImportApiErrorForLocale(locale, "missingFile"),
        code: "VALIDATION_ERROR",
        requestId,
      },
      { status: 400 },
    );
  }

  if (isImportFileTooLarge(file.size)) {
    return fileTooLargeResponse(locale, requestId);
  }

  const buffer = await file.arrayBuffer();
  const fileCheck = validateImportFile(file.name, buffer);
  if (!fileCheck.ok) {
    return NextResponse.json(
      {
        error: formatImportValidationErrorForLocale(locale, fileCheck.errorKey),
        code: "INVALID_FILE",
        requestId,
      },
      { status: 415 },
    );
  }

  const personFilter = personFilterFromRequestUrl(request.url);
  const dedup = await loadImportPreviewDedupOptions(userId, personFilter);

  if (previewOnly) {
    try {
      const { preview, yearEndAum } = await buildWorkbookImportPreview(
        userId,
        buffer,
        file.name,
        dedup,
        personFilter,
      );
      return NextResponse.json({ ok: true, preview, yearEndAum });
    } catch (err) {
      const formatKey = importFormatErrorKey(err);
      if (formatKey) {
        return NextResponse.json(
          {
            error: formatImportValidationErrorForLocale(locale, formatKey),
            code: "INVALID_FILE",
            requestId,
          },
          { status: 415 },
        );
      }
      logger.error("import.preview_failed", {
        route: "import",
        requestId,
        userId,
        error: err instanceof Error ? err.message : String(err),
      });
      return NextResponse.json(
        {
          error: formatImportApiErrorForLocale(locale, "serverError"),
          code: "INTERNAL",
          requestId,
        },
        { status: 500 },
      );
    }
  }

  try {
    await assertCanWriteCaptainData(userId);
    const result = await enqueueImportWorkbookJob({
      userId,
      filename: file.name,
      buffer,
      selectedSheetsRaw: form.get("selectedSheets"),
      transactionAccountMapping:
        parseTransactionAccountMappingInput(
          form.get("transactionAccountMapping"),
        ) ?? {},
      transactionInstrumentMapping:
        parseTransactionInstrumentMappingInput(
          form.get("transactionInstrumentMapping"),
        ) ?? {},
      acknowledgeHoldingsSync: parseAcknowledgeHoldingsSyncInput(
        form.get("acknowledgeHoldingsSync"),
      ),
      dedup,
      personFilter,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          error: result.reason
            ? formatImportGateReasonForLocale(locale, result.reason)
            : formatImportValidationFailedForLocale(locale),
          code: "IMPORT_GATE",
          requestId,
          preview: result.preview,
        },
        { status: 422 },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        jobId: result.jobId,
        preview: result.preview,
        message: formatImportApiMessageForLocale(locale, "importStarted"),
      },
      { status: 202 },
    );
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
    const formatKey = importFormatErrorKey(err);
    if (formatKey) {
      return NextResponse.json(
        {
          error: formatImportValidationErrorForLocale(locale, formatKey),
          code: "INVALID_FILE",
          requestId,
        },
        { status: 415 },
      );
    }
    if (err instanceof EntitlementError) {
      return mapApiError(err, {
        route: "import",
        userId,
        requestId,
      });
    }
    if (isRateLimitExceededError(err)) {
      return NextResponse.json(
        {
          error: formatImportRateLimitErrorForLocale(
            locale,
            err.max,
            err.windowMs,
          ),
          code: "RATE_LIMIT",
          requestId,
        },
        { status: 429 },
      );
    }
    logger.error("import.enqueue_failed", {
      route: "import",
      requestId,
      userId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      {
        error: formatImportApiErrorForLocale(locale, "serverError"),
        code: "INTERNAL",
        requestId,
      },
      { status: 500 },
    );
  }
}

/** GET /api/import?jobId= — poll import job status */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const locale = await resolveRequestLocale();
  const jobId = new URL(request.url).searchParams.get("jobId");
  if (!jobId) {
    return NextResponse.json(
      {
        error: formatImportApiErrorForLocale(locale, "missingJobId"),
        code: "VALIDATION_ERROR",
        requestId,
      },
      { status: 400 },
    );
  }

  const job = await getImportJobStatusForUser(userId, jobId);
  if (!job) {
    return NextResponse.json(
      {
        error: formatImportApiErrorForLocale(locale, "notFound"),
        code: "NOT_FOUND",
        requestId,
      },
      { status: 404 },
    );
  }

  return NextResponse.json(job);
}
