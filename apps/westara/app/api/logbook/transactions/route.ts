import { NextResponse } from "next/server";
import type { z } from "zod";

import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  parseLogbookAccountIdsFromSearchParams,
  parseLogbookYearsFromSearchParams,
} from "@/lib/captain/core/multi-filter-shared";
import { mapLogbookTransactionCreateError } from "@/lib/captain/logbook/logbook-api-errors";
import { getLogbookRowsPaginated } from "@/lib/captain/reports/logbook";
import {
  LOGBOOK_EXPORT_MAX_ROWS,
  LOGBOOK_MAX_PAGE_SIZE,
  parseLogbookYearFilter,
} from "@/lib/captain/reports/logbook-shared";
import { parseLogbookTypesFromSearchParams } from "@/lib/captain/reports/logbook-table-shared";
import {
  createLogbookTransaction,
  PossibleDuplicateLogbookError,
} from "@/lib/captain/reports/logbook-transactions";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import {
  assertCanWriteCaptainData,
  mapHouseholdWriteError,
} from "@/lib/household/write-access";
import {
  type LogbookTransactionCreateInput,
  logbookListQuerySchema,
  logbookTransactionCreateSchema,
} from "@/lib/validations/logbook";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let body: LogbookTransactionCreateInput;
  try {
    const json: unknown = await request.json();
    body = logbookTransactionCreateSchema.parse(json);
  } catch (err) {
    return mapApiError(err, {
      route: "logbook.transactions.create",
      userId,
      requestId,
      fallbackMessage: "Invalid payload",
    });
  }

  const personFilter = parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );

  try {
    await assertCanWriteCaptainData(userId);
    await assertSymbolQuotaForSymbols(userId, [body.symbol]);
    const transaction = await createLogbookTransaction(
      userId,
      body,
      personFilter,
    );
    const rowOwner =
      personFilter.kind === "person" ? personFilter.userId : userId;
    const { revalidateFleetBridgeCachesForActorAndOwner } = await import(
      "@/lib/captain/fleet/invalidate-fleet-caches"
    );
    await revalidateFleetBridgeCachesForActorAndOwner(userId, rowOwner);
    const { logger } = await import("@/lib/logger");
    logger.info("logbook.transaction.created", {
      requestId,
      userId,
      transactionId: transaction.id,
      symbol: transaction.symbol,
      transactionType: transaction.transactionType,
      attachedInstrument: Boolean(body.instrument),
    });
    return NextResponse.json({ ok: true, transaction }, { status: 201 });
  } catch (error) {
    if (error instanceof PossibleDuplicateLogbookError) {
      return NextResponse.json(
        {
          error: "A similar transaction may already exist in your logbook.",
          code: "POSSIBLE_DUPLICATE",
          requestId,
          matches: error.matches,
        },
        { status: 409 },
      );
    }
    const forbidden = mapHouseholdWriteError(error, requestId);
    if (forbidden) return forbidden;
    return mapLogbookTransactionCreateError(error, { userId, requestId });
  }
}

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { searchParams } = new URL(request.url);
  const raw = {
    page: searchParams.get("page") ?? undefined,
    pageSize: searchParams.get("pageSize") ?? undefined,
    query: searchParams.get("query") ?? undefined,
    accountId: searchParams.get("accountId") ?? undefined,
    accounts: searchParams.get("accounts") ?? undefined,
    transactionType: searchParams.get("transactionType") ?? undefined,
    types: searchParams.get("types") ?? undefined,
    year: searchParams.get("year") ?? undefined,
    years: searchParams.get("years") ?? undefined,
    sortBy: searchParams.get("sortBy") ?? undefined,
    sortDir: searchParams.get("sortDir") ?? undefined,
    enrichRealized: searchParams.get("enrichRealized") ?? undefined,
  };

  let params: z.infer<typeof logbookListQuerySchema>;
  try {
    params = logbookListQuerySchema.parse(raw);
  } catch (err) {
    return mapApiError(err, {
      route: "logbook.transactions.list",
      userId,
      requestId,
      fallbackMessage: "Invalid query",
    });
  }

  const pageSize = Math.min(
    params.pageSize ?? LOGBOOK_MAX_PAGE_SIZE,
    LOGBOOK_EXPORT_MAX_ROWS,
  );

  const accountIds = parseLogbookAccountIdsFromSearchParams({
    accounts: searchParams.get("accounts"),
    accountId: params.accountId,
  });
  const years = parseLogbookYearsFromSearchParams(
    {
      years: searchParams.get("years"),
      year:
        searchParams.get("year") ??
        (params.year != null ? String(params.year) : undefined),
    },
    parseLogbookYearFilter,
  );
  const transactionTypes = parseLogbookTypesFromSearchParams({
    types: searchParams.get("types"),
    transactionType: params.transactionType,
  });

  const personFilter = parseHouseholdPersonFilter(
    searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );

  try {
    const list = await getLogbookRowsPaginated(
      userId,
      {
        page: params.page,
        pageSize,
        query: params.query,
        accountIds: accountIds.length > 0 ? accountIds : undefined,
        transactionTypes:
          transactionTypes.length > 0 ? transactionTypes : undefined,
        years: years.length > 0 ? years : undefined,
        sortBy: params.sortBy,
        sortDir: params.sortDir,
        enrichRealized: params.enrichRealized,
      },
      personFilter,
    );

    return NextResponse.json(list);
  } catch (error) {
    return mapApiError(error, {
      route: "logbook.transactions.list",
      userId,
      requestId,
      event: "logbook.transactions.list_failed",
      fallbackMessage: "Failed to load transactions",
    });
  }
}
