import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { BudgetSpend } from "@/components/captain/budget/budget-deep-dive";
import { BudgetContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { getSession } from "@/lib/auth/session";
import { isAccountAggregationConfigured } from "@/lib/captain/account-aggregation/account-aggregation";
import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";
import { cfoPackReferenceAsOf } from "@/lib/captain/ai/cfo-pack-shared";
import { buildExpense90dFacts } from "@/lib/captain/ai/expense-90d-audit-shared";
import { overviewScopeKey } from "@/lib/captain/ai/overview-insights-shared";
import { getBudgetPageData } from "@/lib/captain/budget";
import {
  parseBudgetSpendAccountId,
  shouldStripBudgetSpendAccountIdQuery,
} from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import { summarizeBudgetCompanionAudit } from "@/lib/captain/budget/budget-companion-nudges-shared";
import { countBudgetInboxAccountTransfers } from "@/lib/captain/budget/budget-inbox-list-shared";
import { budgetSpendPageRemountKey } from "@/lib/captain/budget/budget-page-remount-shared";
import {
  BUDGET_SPEND_MONTH_ALL,
  budgetSpendHrefWithoutAccountId,
  isBudgetSpendMonthAll,
  resolveBudgetCategoryFilter,
  resolveBudgetSpendPeriod,
} from "@/lib/captain/budget/budget-period-shared";
import { spendHeroTodayIso } from "@/lib/captain/budget/budget-spend-hero-shared";
import { getAccountStatements } from "@/lib/captain/budget/budget-statements";
import {
  checkBudgetConsistency,
  countBudgetAccountTransferBookings,
  getBudgetAccountCashFlow,
  getBudgetTransactions,
  getBudgetTransactionsPage,
} from "@/lib/captain/budget/budget-transactions";
import { budgetLookbackRange } from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  needsServerCategoryScopedTransactions,
  normalizeBudgetTransactionCategoryFilter,
} from "@/lib/captain/budget/budget-transactions-shared";
import {
  listAccountReconcileHints,
  listSavingsAccountRefs,
} from "@/lib/captain/budget/savings-accounts";
import { getContractsEnabled } from "@/lib/captain/contracts/contracts-gate";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getFleetAccountsForLedger } from "@/lib/captain/fleet";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.budgetSpend");
  return { title: t("title"), description: t("description") };
}

type BudgetSpendPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function BudgetSpendPage({
  searchParams,
}: BudgetSpendPageProps) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const params = await searchParams;
  const personFilter = parseHouseholdPersonFilter(
    typeof params.person === "string"
      ? params.person
      : Array.isArray(params.person)
        ? params.person[0]
        : undefined,
  );
  const accountIdParam =
    typeof params.accountId === "string"
      ? params.accountId
      : Array.isArray(params.accountId)
        ? params.accountId[0]
        : undefined;
  const parsedAccountId = parseBudgetSpendAccountId(accountIdParam);
  const [
    { rows, years },
    t,
    planLabel,
    savingsAccounts,
    accountReconcileHints,
    ledgerAccounts,
    profile,
  ] = await Promise.all([
    getBudgetPageData(userId, personFilter),
    getTranslations("pages.budgetSpend"),
    getCaptainPlanEyebrowLabel(userId),
    listSavingsAccountRefs(userId, personFilter),
    listAccountReconcileHints(userId, personFilter),
    parsedAccountId
      ? getFleetAccountsForLedger(userId, personFilter)
      : Promise.resolve([]),
    getCaptainProfile(userId),
  ]);

  const period = resolveBudgetSpendPeriod(
    {
      year:
        typeof params.year === "string"
          ? params.year
          : Array.isArray(params.year)
            ? params.year[0]
            : undefined,
      month:
        typeof params.month === "string"
          ? params.month
          : Array.isArray(params.month)
            ? params.month[0]
            : undefined,
    },
    rows,
  );

  // Bare /budget/spend stays on this URL. A redirect onto ?year&month is
  // cached as the canonical URL for the path and then reused for every other
  // search string, so month=all never commits. useBudgetSpendUrl fills a
  // missing year or month on the client.

  const yearAll = isBudgetSpendMonthAll(period.month);
  const periodMonth =
    typeof period.month === "number" ? period.month : undefined;
  const categoryParam =
    typeof params.category === "string"
      ? params.category
      : Array.isArray(params.category)
        ? params.category[0]
        : undefined;
  const categoryFilter = resolveBudgetCategoryFilter(categoryParam, rows);
  const accountFilterRow = parsedAccountId
    ? (ledgerAccounts.find(
        (account) =>
          account.id === parsedAccountId &&
          accountTypeFeedsActuals(account.accountType),
      ) ?? null)
    : null;
  const accountFilter = accountFilterRow
    ? { id: accountFilterRow.id, name: accountFilterRow.name }
    : null;
  if (
    shouldStripBudgetSpendAccountIdQuery(
      accountIdParam,
      Boolean(accountFilterRow),
    )
  ) {
    redirect(budgetSpendHrefWithoutAccountId(params));
  }
  const accountId = accountFilter?.id ?? null;
  const scopedCategory = needsServerCategoryScopedTransactions({
    yearAll,
    category: categoryFilter,
  })
    ? normalizeBudgetTransactionCategoryFilter(categoryFilter)
    : null;

  const spendAsOf =
    yearAll || periodMonth == null
      ? spendHeroTodayIso(profile.timezone)
      : cfoPackReferenceAsOf(
          period.year,
          periodMonth,
          new Date(),
          profile.timezone,
        );
  const lookback = budgetLookbackRange(spendAsOf, 180);

  // One batch: none of these reads waits on another.
  // Period list is always unfiltered (reconcile + status). Category filter for
  // Year-All is a separate scoped fetch so older months are not missed.
  const [
    transactionsPage,
    periodStatements,
    accountCashFlow,
    yearTransferCount,
    categoryScopedPage,
    auditRows,
    contractsEnabled,
  ] = await Promise.all([
    yearAll || periodMonth == null
      ? getBudgetTransactionsPage(
          userId,
          { year: period.year, accountId },
          personFilter,
        )
      : getBudgetTransactions(
          userId,
          {
            year: period.year,
            month: periodMonth,
            accountId,
          },
          personFilter,
        ).then((rows) => ({
          rows,
          hasMore: false,
          nextCursor: null as string | null,
        })),
    getAccountStatements(
      userId,
      {
        year: period.year,
        month: periodMonth,
        accountId: accountId ?? undefined,
        limit: 20,
      },
      personFilter,
    ).catch(() => [] as Awaited<ReturnType<typeof getAccountStatements>>),
    accountId
      ? getBudgetAccountCashFlow(
          userId,
          {
            year: period.year,
            month: periodMonth,
            accountId,
          },
          personFilter,
        )
      : Promise.resolve(null),
    yearAll
      ? countBudgetAccountTransferBookings(
          userId,
          { year: period.year, accountId },
          personFilter,
        )
      : Promise.resolve(0),
    scopedCategory
      ? getBudgetTransactionsPage(
          userId,
          {
            year: period.year,
            category: scopedCategory,
            accountId,
          },
          personFilter,
        )
      : Promise.resolve(null),
    !accountId && lookback
      ? getBudgetTransactions(
          userId,
          { from: lookback.from, toExclusive: lookback.toExclusive },
          personFilter,
        )
      : Promise.resolve([]),
    getContractsEnabled(userId),
  ]);
  const transactions = transactionsPage.rows;
  const transferBookingCount = yearAll
    ? yearTransferCount
    : countBudgetInboxAccountTransfers(transactions);

  // Dev / debug diagnostics (run the review's spirit queries)
  const debugParam =
    typeof params.debug === "string"
      ? params.debug
      : Array.isArray(params.debug)
        ? params.debug[0]
        : undefined;

  if (process.env.NODE_ENV !== "production" || debugParam === "budget") {
    checkBudgetConsistency(userId, period.year, periodMonth, personFilter)
      .then((c) => {
        if (
          c &&
          (c.orphanTxBuckets ||
            c.leftoverRollups ||
            c.ghostZeroRollups ||
            c.details.length)
        ) {
          console.log("[budget-consistency]", c);
        }
      })
      .catch(() => {});
  }

  // Period only — do not key on row/tx counts (see budget-page-remount-shared).
  const dataKey = budgetSpendPageRemountKey(
    period.year,
    yearAll ? BUDGET_SPEND_MONTH_ALL : period.month,
    serializeHouseholdPersonFilter(personFilter),
    accountId ?? "",
  );

  const companionAuditActuals = auditRows.map((row) => ({
    id: row.id,
    date: row.date,
    payee: row.payee,
    flow: row.flow,
    amount: row.amount,
    category: row.category,
  }));
  const expense90dFacts =
    !accountId && auditRows.length > 0
      ? buildExpense90dFacts({
          asOf: spendAsOf,
          actuals: companionAuditActuals,
          scopeKey: overviewScopeKey(personFilter),
          personQuery:
            personFilter.kind === "all"
              ? null
              : serializeHouseholdPersonFilter(personFilter),
          contractsEnabled,
        })
      : [];

  return (
    <Suspense fallback={<BudgetContentSkeleton variant="spend" />}>
      <BudgetSpend
        key={dataKey}
        shell={{
          eyebrow: applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel),
          title: t("title"),
          titleCompact: t("titleShort"),
        }}
        initialRows={rows}
        initialTransactions={transactions}
        initialTransactionsHasMore={transactionsPage.hasMore}
        initialTransactionsCursor={transactionsPage.nextCursor}
        initialCategoryScoped={
          scopedCategory && categoryScopedPage
            ? {
                category: scopedCategory,
                rows: categoryScopedPage.rows,
                hasMore: categoryScopedPage.hasMore,
                nextCursor: categoryScopedPage.nextCursor,
              }
            : null
        }
        initialStatements={periodStatements}
        years={years}
        accountFilter={accountFilter}
        initialAccountCashFlow={accountCashFlow}
        initialTransferBookingCount={transferBookingCount}
        openBankingConfigured={isAccountAggregationConfigured()}
        expense90dFacts={expense90dFacts}
        companionAudit={
          companionAuditActuals.length > 0
            ? summarizeBudgetCompanionAudit(companionAuditActuals, spendAsOf)
            : null
        }
        savingsAccounts={savingsAccounts}
        accountReconcileHints={accountReconcileHints}
        timeZone={profile.timezone}
      />
    </Suspense>
  );
}
