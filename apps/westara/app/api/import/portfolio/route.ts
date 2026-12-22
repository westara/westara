import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  formatImportApiErrorForLocale,
  formatImportApiMessageForLocale,
  formatImportGateReasonForLocale,
  formatImportPrepNoticeForLocale,
  formatImportRateLimitErrorForLocale,
  formatImportValidationErrorForLocale,
  formatImportValidationFailedForLocale,
} from "@/lib/captain/import/import-copy-server";
import { importFormatErrorKey } from "@/lib/captain/import/import-format-error-shared";
import { parseTransactionInstrumentMappingInput } from "@/lib/captain/import/import-instrument-map-shared";
import {
  isImportFileTooLarge,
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
import { parseBrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import { prepareBrokerImportFile } from "@/lib/captain/import/parsers/prepare-broker-import";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";
import { isRateLimitExceededError } from "@/lib/rate-limit";

/**
 * POST /api/import/portfolio
 * Broker-aware portfolio import — converts broker CSV / Westara JSON server-side.
 * - ?mode=preview — parse only
 * - default — queue import job
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const locale = await resolveRequestLocale();
  const previewOnly =
    new URL(request.url).searchParams.get("mode") === "preview";

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: formatImportApiErrorForLocale(locale, "missingFile") },
      { status: 400 },
    );
  }

  if (isImportFileTooLarge(file.size)) {
    return NextResponse.json(
      {
        error: formatImportApiErrorForLocale(locale, "fileTooLarge", {
          limit: MAX_IMPORT_LABEL,
        }),
      },
      { status: 413 },
    );
  }

  const brokerRaw = form.get("broker");
  const broker = parseBrokerPresetId(
    typeof brokerRaw === "string" ? brokerRaw : null,
  );

  // Validate the original upload first so format errors stay 415 + validation copy.
  const originalBuffer = await file.arrayBuffer();
  const originalCheck = validateImportFile(file.name, originalBuffer);
  if (!originalCheck.ok) {
    return NextResponse.json(
      {
        error: formatImportValidationErrorForLocale(
          locale,
          originalCheck.errorKey,
        ),
      },
      { status: 415 },
    );
  }

  let uploadFile = file;
  let brokerMeta: {
    broker: string;
    converted: boolean;
    rowCount?: number;
    message?: string;
  } | null = null;

  try {
    // Re-wrap the same bytes so prep does not need a second disk read of the FormData part.
    const prepSource = new File([originalBuffer], file.name, {
      type: file.type,
      lastModified: file.lastModified,
    });
    const prep = await prepareBrokerImportFile(prepSource, broker);
    uploadFile = prep.file;
    brokerMeta = {
      broker: prep.broker,
      converted: prep.converted,
      rowCount: prep.rowCount,
      message: prep.notice
        ? formatImportPrepNoticeForLocale(locale, prep.notice, prep.broker)
        : undefined,
    };
  } catch (err) {
    const formatKey = importFormatErrorKey(err);
    if (formatKey) {
      return NextResponse.json(
        {
          error: formatImportValidationErrorForLocale(locale, formatKey),
        },
        { status: 415 },
      );
    }
    return NextResponse.json(
      {
        error: formatImportApiErrorForLocale(locale, "brokerConversionFailed"),
      },
      { status: 422 },
    );
  }

  const buffer = await uploadFile.arrayBuffer();
  const fileCheck = validateImportFile(uploadFile.name, buffer);
  if (!fileCheck.ok) {
    return NextResponse.json(
      {
        error: formatImportValidationErrorForLocale(locale, fileCheck.errorKey),
      },
      { status: 415 },
    );
  }

  const personFilter = personFilterFromRequestUrl(request.url);
  const dedup = await loadImportPreviewDedupOptions(userId, personFilter);

  if (previewOnly) {
    const { preview, yearEndAum } = await buildWorkbookImportPreview(
      userId,
      buffer,
      uploadFile.name,
      dedup,
      personFilter,
    );
    return NextResponse.json({
      ok: true,
      preview,
      yearEndAum,
      broker: brokerMeta,
    });
  }

  try {
    await assertCanWriteCaptainData(userId);
    const result = await enqueueImportWorkbookJob({
      userId,
      filename: uploadFile.name,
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
          preview: result.preview,
          broker: brokerMeta,
        },
        { status: 422 },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        jobId: result.jobId,
        preview: result.preview,
        broker: brokerMeta,
        message: formatImportApiMessageForLocale(
          locale,
          "portfolioImportStarted",
        ),
      },
      { status: 202 },
    );
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, requestId);
    if (forbidden) return forbidden;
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
    logger.error("import.portfolio.enqueue_failed", {
      route: "import/portfolio",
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

/** GET /api/import/portfolio?jobId= — poll portfolio import job */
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
