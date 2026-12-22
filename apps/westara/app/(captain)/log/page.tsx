import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { BankAisLogbookWhisper } from "@/components/captain/bank-ais/bank-ais-actuals-whisper";
import { CaptainPageHeaderSlotShell } from "@/components/captain/captain-header-action-slot";
import { LogbookContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { LogbookPageClient } from "@/components/captain/logbook-page-client";
import { getSession } from "@/lib/auth/session";
import {
  parseLogbookAccountIdsFromParams,
  parseLogbookYearsFromSearchParams,
} from "@/lib/captain/core/multi-filter-shared";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getFleetAccountsForLedger } from "@/lib/captain/fleet";
import {
  parseLogbookCreateDraftFromSearchParams,
  parseLogbookCreateType,
} from "@/lib/captain/logbook/logbook-create-shared";
import { listUserInstruments } from "@/lib/captain/pricing/instruments";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  getLogbookAccountCounts,
  getLogbookPageData,
  getLogbookRowById,
  getLogbookYearsWithData,
} from "@/lib/captain/reports/logbook";
import {
  normalizeLogbookSearchQuery,
  parseLogbookYearFilter,
} from "@/lib/captain/reports/logbook-shared";
import {
  parseLogbookTransactionId,
  parseLogbookTypesFromSearchParams,
} from "@/lib/captain/reports/logbook-table-shared";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.logbook");
  return { title: t("title"), description: t("description") };
}

type LogPageProps = {
  searchParams: Promise<{
    accountId?: string;
    accounts?: string;
    query?: string;
    year?: string;
    years?: string;
    types?: string;
    transactionType?: string;
    create?: string;
    type?: string;
    amount?: string;
    notes?: string;
    symbol?: string;
    transaction?: string;
    person?: string;
  }>;
};

export default async function LogPage({ searchParams }: LogPageProps) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const {
    accountId: legacyAccountId,
    accounts: rawAccounts,
    query: rawQuery,
    year: rawYear,
    years: rawYears,
    types: rawTypes,
    transactionType: legacyTransactionType,
    create,
    type: rawType,
    amount: rawAmount,
    notes: rawNotes,
    symbol: rawSymbol,
    transaction: rawTransaction,
    person,
  } = await searchParams;
  const personFilter = parseHouseholdPersonFilter(person);
  const initialCreateDraft = parseLogbookCreateDraftFromSearchParams({
    accountId: legacyAccountId,
    type: rawType,
    amount: rawAmount,
    notes: rawNotes,
    symbol: rawSymbol,
  });
  const initialCreateType =
    initialCreateDraft?.transactionType ?? parseLogbookCreateType(rawType);
  const highlightTransactionId = parseLogbookTransactionId(rawTransaction);
  let initialQuery = normalizeLogbookSearchQuery(rawQuery) ?? "";

  const allAccounts = await getFleetAccountsForLedger(userId, personFilter);
  const filterAccounts = allAccounts.map((account) => ({
    id: account.id,
    name: account.name,
    color: account.color,
    accountType: account.accountType,
    ownerLabel: account.ownerLabel,
  }));
  const validAccountIds = new Set(filterAccounts.map((account) => account.id));

  const initialAccountIds = parseLogbookAccountIdsFromParams(
    { accounts: rawAccounts, accountId: legacyAccountId },
    validAccountIds,
  );
  const initialYears = parseLogbookYearsFromSearchParams(
    { years: rawYears, year: rawYear },
    parseLogbookYearFilter,
  );
  const initialTypeFilters = parseLogbookTypesFromSearchParams({
    types: rawTypes,
    transactionType: legacyTransactionType,
  });

  const initialHighlightTransaction = highlightTransactionId
    ? await getLogbookRowById(userId, highlightTransactionId, personFilter)
    : null;

  let resolvedInitialYears = initialYears;
  if (
    resolvedInitialYears.length === 0 &&
    initialHighlightTransaction?.transactionDate
  ) {
    const year = parseLogbookYearFilter(
      initialHighlightTransaction.transactionDate.slice(0, 4),
    );
    if (year != null) resolvedInitialYears = [year];
  }

  if (!initialQuery && initialHighlightTransaction) {
    initialQuery = initialHighlightTransaction.symbol;
  }

  /** Account filters come only from URL params — never inferred from ?transaction=. */
  const resolvedInitialAccountIds = initialAccountIds;

  const [
    pageData,
    accountTransactionCounts,
    transactionYears,
    instruments,
    profile,
    t,
    planLabel,
  ] = await Promise.all([
    getLogbookPageData(
      userId,
      {
        accountIds:
          resolvedInitialAccountIds.length > 0
            ? resolvedInitialAccountIds
            : undefined,
        query: initialQuery || undefined,
        years:
          resolvedInitialYears.length > 0 ? resolvedInitialYears : undefined,
        transactionTypes:
          initialTypeFilters.length > 0 ? initialTypeFilters : undefined,
      },
      personFilter,
    ),
    getLogbookAccountCounts(userId, personFilter),
    getLogbookYearsWithData(userId, personFilter),
    listUserInstruments(userId, personFilter),
    getCaptainProfile(userId),
    getTranslations("pages.logbook"),
    getCaptainPlanEyebrowLabel(userId),
  ]);
  // Drop totals from the client list payload (header event-count chip removed).
  const { totals: _totals, accounts, ...initialList } = pageData;

  const resolvedFilterAccounts =
    filterAccounts.length > 0 ? filterAccounts : accounts;

  return (
    <CaptainPageHeaderSlotShell
      className="logbook-page"
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      titleBadge={
        <Suspense fallback={null}>
          <HouseholdPersonFilterChip />
        </Suspense>
      }
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      wide
      compact
      showDescription
      meta={<BankAisLogbookWhisper />}
    >
      <Suspense fallback={<LogbookContentSkeleton />}>
        <LogbookPageClient
          initialList={initialList}
          filterAccounts={resolvedFilterAccounts}
          allAccounts={allAccounts}
          accountTransactionCounts={accountTransactionCounts}
          transactionYears={transactionYears}
          initialAccountIds={resolvedInitialAccountIds}
          initialQuery={initialQuery}
          initialYears={resolvedInitialYears}
          initialTypeFilters={initialTypeFilters}
          initialOpenCreate={create === "1" && allAccounts.length > 0}
          initialCreateType={initialCreateType}
          initialCreateDraft={initialCreateDraft}
          initialHighlightTransaction={initialHighlightTransaction}
          knownInstruments={instruments}
          baseCurrency={profile.baseCurrency}
        />
      </Suspense>
    </CaptainPageHeaderSlotShell>
  );
}
