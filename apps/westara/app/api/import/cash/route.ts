import { NextResponse } from "next/server";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { applyCashBalanceSnapshot } from "@/lib/captain/import/cash-snapshot";
import { isCashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import {
  CashSnapshotUndoChangedError,
  CashSnapshotUndoTokenError,
  undoCashBalanceSnapshot,
} from "@/lib/captain/import/cash-snapshot-undo";
import { parseCashSnapshotUndoBody } from "@/lib/captain/import/cash-snapshot-undo-shared";
import { signCashSnapshotUndoToken } from "@/lib/captain/import/cash-snapshot-undo-token";
import {
  formatImportApiErrorForLocale,
  formatImportCashSnapshotErrorForLocale,
  formatImportPrepNoticeForLocale,
  formatImportValidationErrorForLocale,
} from "@/lib/captain/import/import-copy-server";
import { importFormatErrorKey } from "@/lib/captain/import/import-format-error-shared";
import {
  isImportFileTooLarge,
  MAX_IMPORT_LABEL,
} from "@/lib/captain/import/import-limits";
import {
  parseWorkbook,
  toImportPreview,
} from "@/lib/captain/import/import-parser";
import { getLogbookTransactionDedupIndex } from "@/lib/captain/import/import-persist";
import { validateImportFile } from "@/lib/captain/import/import-validation";
import { prepareBrokerImportFile } from "@/lib/captain/import/parsers/prepare-broker-import";
import { authSecret } from "@/lib/env";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";

/**
 * POST /api/import/cash
 * - JSON body: quick balance snapshot { accountId, balanceEur, asOfDate }
 * - multipart + ?mode=preview: cash CSV preview
 */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const locale = await resolveRequestLocale();

  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as {
      accountId?: string;
      balanceEur?: number;
      asOfDate?: string;
      notes?: string;
      notesKind?: "snapshot" | "statement_closing";
      force?: boolean;
      undo?: unknown;
      statementIban?: unknown;
      /** Import switch on only by the CLBD default: server re-checks the IBAN. */
      requireFullIbanMatch?: unknown;
    } | null;

    if (body?.undo) {
      return handleCashSnapshotUndo(userId, body.undo, locale, request);
    }

    if (!body?.accountId || body.balanceEur == null || !body.asOfDate) {
      return NextResponse.json(
        {
          error: formatImportApiErrorForLocale(locale, "cashRequiredFields"),
        },
        { status: 400 },
      );
    }

    const notesKind =
      body.notesKind === "statement_closing" || body.notesKind === "snapshot"
        ? body.notesKind
        : undefined;

    try {
      await assertCanWriteCaptainData(userId);
      const result = await applyCashBalanceSnapshot(
        userId,
        {
          accountId: body.accountId,
          balanceEur: Number(body.balanceEur),
          asOfDate: body.asOfDate,
          notes: body.notes,
          notesKind,
          force: body.force === true,
          statementIban:
            typeof body.statementIban === "string"
              ? body.statementIban.slice(0, 64)
              : null,
          requireFullIbanMatch: body.requireFullIbanMatch === true,
        },
        {
          locale,
          personFilter: personFilterFromRequestUrl(request.url),
        },
      );
      return NextResponse.json({
        ok: true,
        result: { ...result, undoToken: undoTokenFor(userId, result) },
      });
    } catch (err) {
      const forbidden = mapHouseholdWriteError(err, requestId);
      if (forbidden) return forbidden;
      const message = formatImportCashSnapshotErrorForLocale(locale, err);
      if (isCashSnapshotError(err) && err.code === "staleAsOf") {
        return NextResponse.json(
          { code: "staleAsOf", message, error: message },
          { status: 409 },
        );
      }
      return NextResponse.json({ error: message }, { status: 422 });
    }
  }

  const { searchParams } = new URL(request.url);
  const previewOnly = searchParams.get("mode") === "preview";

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

  let prep: Awaited<ReturnType<typeof prepareBrokerImportFile>>;
  try {
    const prepSource = new File([originalBuffer], file.name, {
      type: file.type,
      lastModified: file.lastModified,
    });
    prep = await prepareBrokerImportFile(prepSource, "other", {
      cashMode: true,
    });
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
    logger.warn("import.cash.broker_prep_failed", { route: "import/cash" });
    return NextResponse.json(
      {
        error: formatImportApiErrorForLocale(locale, "brokerConversionFailed"),
      },
      { status: 422 },
    );
  }

  const buffer = await prep.file.arrayBuffer();
  const fileCheck = validateImportFile(prep.file.name, buffer);
  if (!fileCheck.ok) {
    return NextResponse.json(
      {
        error: formatImportValidationErrorForLocale(locale, fileCheck.errorKey),
      },
      { status: 415 },
    );
  }

  try {
    const dedupIndex = await getLogbookTransactionDedupIndex(userId);

    let parsed: ReturnType<typeof parseWorkbook>;
    try {
      parsed = parseWorkbook(buffer);
    } catch {
      logger.warn("import.cash.parse_failed", { route: "import/cash" });
      return NextResponse.json(
        { error: formatImportApiErrorForLocale(locale, "cashCsvParseFailed") },
        { status: 422 },
      );
    }

    const preview = toImportPreview(parsed, prep.file.name, {
      existingTransactionHashes: dedupIndex.importHashes,
      existingEconomicKeyCounts: dedupIndex.economicKeyCounts,
      existingEconomicMatchIndex: dedupIndex.economicMatchIndex,
      existingExternalRefs: dedupIndex.externalRefs,
      existingExternalRefsBare: dedupIndex.externalRefsBare,
      manualSoftMatchKeys: dedupIndex.manualSoftMatchKeys,
    });

    if (previewOnly) {
      return NextResponse.json({
        ok: true,
        preview,
        broker: {
          broker: prep.broker,
          converted: prep.converted,
          rowCount: prep.rowCount,
          message: prep.notice
            ? formatImportPrepNoticeForLocale(locale, prep.notice, prep.broker)
            : undefined,
        },
      });
    }

    return NextResponse.json(
      {
        error: formatImportApiErrorForLocale(locale, "cashCsvCommitGuard"),
        preview,
      },
      { status: 422 },
    );
  } catch {
    logger.error("import.cash.preview_failed", {
      route: "import/cash",
      requestId,
      userId,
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

async function handleCashSnapshotUndo(
  userId: string,
  raw: unknown,
  locale: Awaited<ReturnType<typeof resolveRequestLocale>>,
  request: Request,
) {
  const input = parseCashSnapshotUndoBody(raw);
  if (!input) {
    return NextResponse.json(
      { error: formatImportApiErrorForLocale(locale, "cashRequiredFields") },
      { status: 400 },
    );
  }
  try {
    await assertCanWriteCaptainData(userId);
    const result = await undoCashBalanceSnapshot(userId, input, {
      locale,
      personFilter: personFilterFromRequestUrl(request.url),
    });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    const forbidden = mapHouseholdWriteError(err, resolveRequestId(request));
    if (forbidden) return forbidden;
    if (err instanceof CashSnapshotUndoTokenError) {
      return NextResponse.json(
        { code: "undoToken", error: "undoToken" },
        { status: 403 },
      );
    }
    if (isCashSnapshotError(err)) {
      return NextResponse.json(
        { error: formatImportCashSnapshotErrorForLocale(locale, err) },
        { status: 422 },
      );
    }
    if (err instanceof CashSnapshotUndoChangedError) {
      return NextResponse.json(
        { code: "undoChanged", error: "undoChanged" },
        { status: 409 },
      );
    }
    throw err;
  }
}

/** Signs what this write replaced so Undo can trust it. Absent token = no Undo. */
function undoTokenFor(
  actorUserId: string,
  result: Awaited<ReturnType<typeof applyCashBalanceSnapshot>>,
): string | undefined {
  if (result.previous === undefined) return undefined;
  try {
    return signCashSnapshotUndoToken(
      actorUserId,
      {
        accountId: result.accountId,
        expected: { balanceEur: result.balanceEur, asOfDate: result.asOfDate },
        previous: result.previous,
      },
      authSecret(),
    );
  } catch (err) {
    logger.warn("cash_snapshot.undo_token_unavailable", {
      error: err instanceof Error ? err.name : "unknown",
    });
    return undefined;
  }
}
