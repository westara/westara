import { NextResponse } from "next/server";
import { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";

import { getLogbookTransactionIdsForFilters } from "@/lib/captain/reports/logbook";
import {
  LOGBOOK_BULK_IDENTIFIER_FIELDS,
  LOGBOOK_BULK_PATCH_MAX_ROWS,
} from "@/lib/captain/reports/logbook-bulk-identifiers-shared";
import {
  formatLogbookBulkPatchApiErrorForLocale,
  formatLogbookBulkPatchTooManyForLocale,
  LOGBOOK_BULK_PATCH_API_ERROR_CODES,
  resolveLogbookBulkPatchZodErrorCode,
} from "@/lib/captain/reports/logbook-copy-server";
import {
  LOGBOOK_MAX_SEARCH_LENGTH,
  LOGBOOK_YEAR_MAX,
  LOGBOOK_YEAR_MIN,
  normalizeLogbookSearchQuery,
} from "@/lib/captain/reports/logbook-shared";
import { bulkPatchLogbookIdentifiers } from "@/lib/captain/reports/logbook-transactions";
import { EntitlementError } from "@/lib/entitlements/access";
import { personFilterFromRequestUrl } from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";

const filtersSchema = z.object({
  query: z
    .string()
    .max(LOGBOOK_MAX_SEARCH_LENGTH)
    .transform((value) => normalizeLogbookSearchQuery(value))
    .optional(),
  accountId: z.string().uuid().optional(),
  accountIds: z.array(z.string().uuid()).optional(),
  transactionType: z
    .enum([
      "buy",
      "sell",
      "dividend",
      "transfer_in",
      "transfer_out",
      "stock_split",
      "fee",
      "opening_balance",
      "all",
    ])
    .optional(),
  transactionTypes: z
    .array(
      z.enum([
        "buy",
        "sell",
        "dividend",
        "transfer_in",
        "transfer_out",
        "stock_split",
        "fee",
        "opening_balance",
      ]),
    )
    .optional(),
  year: z.coerce
    .number()
    .int()
    .min(LOGBOOK_YEAR_MIN)
    .max(LOGBOOK_YEAR_MAX)
    .optional(),
  years: z.array(z.coerce.number().int()).optional(),
});

const bodySchema = z
  .object({
    ids: z
      .array(z.string().uuid())
      .min(1)
      .max(LOGBOOK_BULK_PATCH_MAX_ROWS)
      .optional(),
    filters: filtersSchema.optional(),
    fields: z
      .array(z.enum(LOGBOOK_BULK_IDENTIFIER_FIELDS))
      .min(1)
      .max(LOGBOOK_BULK_IDENTIFIER_FIELDS.length),
    patch: z.object({
      symbol: z.string().trim().min(1).max(32).optional(),
      name: z.string().trim().max(128).nullable().optional(),
      exchange: z.string().trim().max(64).nullable().optional(),
      accountId: z.string().uuid().optional(),
    }),
  })
  .superRefine((body, ctx) => {
    if (!body.ids?.length && !body.filters) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: LOGBOOK_BULK_PATCH_API_ERROR_CODES.NO_SCOPE,
      });
    }
    if (body.fields.includes("symbol") && !body.patch.symbol) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: LOGBOOK_BULK_PATCH_API_ERROR_CODES.TICKER_REQUIRED,
        path: ["patch", "symbol"],
      });
    }
    if (body.fields.includes("accountId") && !body.patch.accountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: LOGBOOK_BULK_PATCH_API_ERROR_CODES.ACCOUNT_REQUIRED,
        path: ["patch", "accountId"],
      });
    }
  });

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const locale = await resolveRequestLocale();

  let body: z.infer<typeof bodySchema>;
  try {
    const json: unknown = await request.json();
    body = bodySchema.parse(json);
  } catch (err) {
    return NextResponse.json(
      {
        error: formatLogbookBulkPatchApiErrorForLocale(
          locale,
          resolveLogbookBulkPatchZodErrorCode(err),
        ),
        code: "VALIDATION_ERROR",
        requestId,
      },
      { status: 400 },
    );
  }

  const personFilter = personFilterFromRequestUrl(request.url);
  let transactionIds = body.ids ?? [];

  if (body.filters) {
    const resolved = await getLogbookTransactionIdsForFilters(
      userId,
      {
        query: body.filters.query,
        accountIds:
          body.filters.accountIds && body.filters.accountIds.length > 0
            ? body.filters.accountIds
            : body.filters.accountId && body.filters.accountId !== "all"
              ? [body.filters.accountId]
              : undefined,
        transactionTypes:
          body.filters.transactionTypes &&
          body.filters.transactionTypes.length > 0
            ? body.filters.transactionTypes
            : body.filters.transactionType &&
                body.filters.transactionType !== "all"
              ? [body.filters.transactionType]
              : undefined,
        years:
          body.filters.years && body.filters.years.length > 0
            ? body.filters.years
            : body.filters.year != null
              ? [body.filters.year]
              : undefined,
      },
      LOGBOOK_BULK_PATCH_MAX_ROWS + 1,
      personFilter,
    );

    if (resolved.length > LOGBOOK_BULK_PATCH_MAX_ROWS) {
      return NextResponse.json(
        {
          error: formatLogbookBulkPatchTooManyForLocale(
            locale,
            resolved.length,
            LOGBOOK_BULK_PATCH_MAX_ROWS,
          ),
          code: "TOO_MANY",
          requestId,
        },
        { status: 422 },
      );
    }

    transactionIds = resolved;
  }

  if (transactionIds.length === 0) {
    return NextResponse.json(
      {
        error: formatLogbookBulkPatchApiErrorForLocale(
          locale,
          "api.noTransactionsMatch",
        ),
        code: "NOT_FOUND",
        requestId,
      },
      { status: 404 },
    );
  }

  try {
    await assertCanWriteCaptainData(userId);
    const updated = await bulkPatchLogbookIdentifiers(
      userId,
      transactionIds,
      body.fields,
      body.patch,
      personFilter,
    );
    const rowOwner =
      personFilter.kind === "person" ? personFilter.userId : userId;
    const { revalidateFleetBridgeCachesForActorAndOwner } = await import(
      "@/lib/captain/fleet/invalidate-fleet-caches"
    );
    await revalidateFleetBridgeCachesForActorAndOwner(userId, rowOwner);
    return NextResponse.json({
      ok: true,
      updated,
      fleetRebuild:
        body.fields.includes("symbol") ||
        body.fields.includes("accountId") ||
        body.fields.includes("name"),
    });
  } catch (error) {
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    const code = error instanceof Error ? error.message : "UNKNOWN";
    if (code === "INVALID_SYMBOL") {
      return NextResponse.json(
        {
          error: formatLogbookBulkPatchApiErrorForLocale(
            locale,
            "api.invalidTicker",
          ),
          code: "INVALID_SYMBOL",
          requestId,
        },
        { status: 400 },
      );
    }
    if (code === "ACCOUNT_NOT_FOUND") {
      return NextResponse.json(
        {
          error: formatLogbookBulkPatchApiErrorForLocale(
            locale,
            "api.accountNotFound",
          ),
          code: "ACCOUNT_NOT_FOUND",
          requestId,
        },
        { status: 404 },
      );
    }
    if (error instanceof EntitlementError) {
      return mapApiError(error, {
        route: "logbook.transactions.bulk_patch",
        userId,
        requestId,
        fallbackMessage: formatLogbookBulkPatchApiErrorForLocale(
          locale,
          "api.updateFailed",
        ),
      });
    }
    logger.error("logbook.transactions.bulk_patch_failed", {
      userId,
      requestId,
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      {
        error: formatLogbookBulkPatchApiErrorForLocale(
          locale,
          "api.updateFailed",
        ),
        code: "INTERNAL",
        requestId,
      },
      { status: 500 },
    );
  }
}
