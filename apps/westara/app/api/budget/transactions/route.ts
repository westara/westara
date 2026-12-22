import { NextResponse } from "next/server";

import { BUDGET_DOMAIN_ERROR_MAP } from "@/lib/api/domain-error-catalog-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  budgetTransactionsAccountIdRequiresYear,
  parseBudgetSpendAccountId,
} from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import { normalizeBudgetInboxSearchQuery } from "@/lib/captain/budget/budget-inbox-search-shared";
import {
  countBudgetAccountTransferBookings,
  createBudgetTransaction,
  createBudgetTransactionsBulk,
  getBudgetAccountCashFlow,
  getBudgetTransactions,
  getBudgetTransactionsPage,
} from "@/lib/captain/budget/budget-transactions";
import {
  BUDGET_TRANSACTIONS_YEAR_FETCH_MAX,
  normalizeBudgetTransactionCategoryFilter,
} from "@/lib/captain/budget/budget-transactions-shared";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { assertCanWriteCaptainData } from "@/lib/household/write-access";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import {
  budgetTransactionBulkCreateSchema,
  budgetTransactionCreateSchema,
} from "@/lib/validations";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const { searchParams } = new URL(request.url);
  const yearRaw = searchParams.get("year");
  const monthRaw = searchParams.get("month");
  const hasYear = yearRaw != null && yearRaw !== "";
  const hasMonth = monthRaw != null && monthRaw !== "";
  const category = normalizeBudgetTransactionCategoryFilter(
    searchParams.get("category"),
  );
  const accountId = parseBudgetSpendAccountId(searchParams.get("accountId"));
  const unbounded = searchParams.get("unbounded") === "1";
  const importImpact = searchParams.get("importImpact") === "1";
  if (budgetTransactionsAccountIdRequiresYear(accountId, yearRaw, unbounded)) {
    return NextResponse.json(
      {
        error: "accountId requires year",
        code: "VALIDATION_ERROR",
        requestId,
      },
      { status: 400 },
    );
  }
  const personFilter = parseHouseholdPersonFilter(
    searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );

  // month requires year; year alone = all months in that year
  if (hasMonth && !hasYear) {
    return NextResponse.json(
      { error: "month requires year", code: "VALIDATION_ERROR", requestId },
      { status: 400 },
    );
  }

  const cursorRaw = searchParams.get("cursor");
  const limitRaw = searchParams.get("limit");
  const search = normalizeBudgetInboxSearchQuery(searchParams.get("search"));

  let year: number | undefined;
  let month: number | undefined;
  if (hasYear) {
    const parsedYear = Number(yearRaw);
    if (
      !Number.isInteger(parsedYear) ||
      parsedYear < 1990 ||
      parsedYear > 2100
    ) {
      return NextResponse.json(
        { error: "Invalid year", code: "VALIDATION_ERROR", requestId },
        { status: 400 },
      );
    }
    year = parsedYear;
    if (hasMonth) {
      const parsedMonth = Number(monthRaw);
      if (
        !Number.isInteger(parsedMonth) ||
        parsedMonth < 1 ||
        parsedMonth > 12
      ) {
        return NextResponse.json(
          { error: "Invalid month", code: "VALIDATION_ERROR", requestId },
          { status: 400 },
        );
      }
      month = parsedMonth;
    }
  }

  // Year-All (year without month): cursor-paged page response
  if (year != null && month == null) {
    let limit = BUDGET_TRANSACTIONS_YEAR_FETCH_MAX;
    if (limitRaw != null && limitRaw !== "") {
      const parsed = Number(limitRaw);
      if (
        !Number.isInteger(parsed) ||
        parsed < 1 ||
        parsed > BUDGET_TRANSACTIONS_YEAR_FETCH_MAX
      ) {
        return NextResponse.json(
          {
            error: `limit must be 1–${BUDGET_TRANSACTIONS_YEAR_FETCH_MAX}`,
            code: "VALIDATION_ERROR",
            requestId,
          },
          { status: 400 },
        );
      }
      limit = parsed;
    }
    const locale = search ? await resolveRequestLocale() : undefined;
    let page: Awaited<ReturnType<typeof getBudgetTransactionsPage>>;
    let cashFlow: Awaited<ReturnType<typeof getBudgetAccountCashFlow>> | null;
    let transferBookingCount: number | null;
    try {
      [page, cashFlow, transferBookingCount] = await Promise.all([
        getBudgetTransactionsPage(
          userId,
          {
            year,
            category,
            accountId,
            cursor: cursorRaw,
            limit,
            ...(search ? { search, locale } : {}),
          },
          personFilter,
        ),
        accountId && !cursorRaw
          ? getBudgetAccountCashFlow(userId, { year, accountId }, personFilter)
          : Promise.resolve(null),
        !cursorRaw && !category
          ? countBudgetAccountTransferBookings(
              userId,
              { year, accountId },
              personFilter,
            )
          : Promise.resolve(null),
      ]);
    } catch (err) {
      return mapApiError(err, {
        route: "budget.transactions.list",
        userId,
        requestId,
        domainMessages: BUDGET_DOMAIN_ERROR_MAP,
        fallbackMessage: "Could not load transactions.",
      });
    }
    return NextResponse.json({
      ok: true,
      rows: page.rows,
      hasMore: page.hasMore,
      nextCursor: page.nextCursor,
      ...(cashFlow ? { cashFlow } : {}),
      ...(transferBookingCount != null ? { transferBookingCount } : {}),
    });
  }

  if (importImpact && (year == null || month == null)) {
    return NextResponse.json(
      {
        error: "importImpact requires year and month",
        code: "VALIDATION_ERROR",
        requestId,
      },
      { status: 400 },
    );
  }

  const rows = await getBudgetTransactions(
    userId,
    year != null && month != null
      ? { year, month, category, accountId, importImpact }
      : {
          ...(category ? { category } : {}),
          ...(accountId ? { accountId } : {}),
          unbounded: true,
        },
    personFilter,
  );
  const cashFlow =
    accountId && year != null && month != null
      ? await getBudgetAccountCashFlow(
          userId,
          { year, month, accountId },
          personFilter,
        )
      : null;

  return NextResponse.json({
    ok: true,
    rows,
    hasMore: false,
    nextCursor: null,
    ...(cashFlow ? { cashFlow } : {}),
  });
}

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      { status: 400 },
    );
  }

  const isBulk =
    typeof json === "object" &&
    json != null &&
    "transactions" in json &&
    Array.isArray((json as { transactions: unknown }).transactions);

  const personFilter = parseHouseholdPersonFilter(
    new URL(request.url).searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );

  try {
    await assertCanWriteCaptainData(userId);
    if (isBulk) {
      const body = budgetTransactionBulkCreateSchema.parse(json);
      const result = await createBudgetTransactionsBulk(
        userId,
        body,
        personFilter,
      );
      return NextResponse.json(
        {
          ok: true,
          rows: result.created,
          created: result.created.length,
          skipped: result.skipped,
          failed: result.failed,
          replaced: result.replaced,
          refreshed: result.refreshed,
          linked: result.linked,
          statement: result.statement,
          starterRulesCreated: result.starterRulesCreated,
          balanceParity: result.balanceParity,
        },
        { status: 201 },
      );
    }

    const body = budgetTransactionCreateSchema.parse(json);
    const row = await createBudgetTransaction(userId, body, personFilter);
    return NextResponse.json({ ok: true, row }, { status: 201 });
  } catch (err) {
    return mapApiError(err, {
      route: "budget.transactions.create",
      userId,
      requestId,
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save transaction.",
    });
  }
}
