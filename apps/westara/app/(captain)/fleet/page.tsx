import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { CaptainPageHeaderSlotShell } from "@/components/captain/captain-header-action-slot";
import { FleetContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { FleetPageMeta } from "@/components/captain/fleet/fleet-page-meta";
import { FleetPageClient } from "@/components/captain/fleet-page-client";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { getSession } from "@/lib/auth/session";
import { parseLogbookAccountIdsFromParams } from "@/lib/captain/core/multi-filter-shared";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getFleetPageData } from "@/lib/captain/fleet";
import { fleetRowsMembershipKey } from "@/lib/captain/fleet/fleet-shared";
import {
  FLEET_SLEEVE_VIEW_COOKIE,
  fleetOpeningViewRedirectQuery,
  fleetPageSearchQuery,
} from "@/lib/captain/fleet/fleet-sleeve-preference-shared";
import { listStatementSleeves } from "@/lib/captain/statements/statement-query";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

function firstSearchParam(
  value: string | string[] | undefined,
): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.fleet");
  return { title: t("title"), description: t("description") };
}

type FleetPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function FleetPage({ searchParams }: FleetPageProps) {
  const raw = await searchParams;
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const cookieStore = await cookies();
  const nextQuery = fleetOpeningViewRedirectQuery(
    fleetPageSearchQuery(raw),
    cookieStore.get(FLEET_SLEEVE_VIEW_COOKIE)?.value,
  );
  if (nextQuery != null) {
    redirect(nextQuery.length > 0 ? `/fleet?${nextQuery}` : "/fleet");
  }

  const highlight = firstSearchParam(raw.highlight);
  const legacyAccountId = firstSearchParam(raw.accountId);
  const rawAccounts = firstSearchParam(raw.accounts);
  const person = firstSearchParam(raw.person);
  const personFilter = parseHouseholdPersonFilter(person);

  const [
    {
      rows,
      accounts,
      instruments,
      baseCurrency,
      fxAsOf,
      fxStale,
      fxRateInfo,
      fxPairs,
      marketFreshness,
    },
    statements,
    t,
    planLabel,
  ] = await Promise.all([
    getFleetPageData(userId, personFilter),
    listStatementSleeves(userId, personFilter),
    getTranslations("pages.fleet"),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  const validAccountIds = new Set(accounts.map((account) => account.id));
  const initialAccountIds = parseLogbookAccountIdsFromParams(
    { accounts: rawAccounts, accountId: legacyAccountId },
    validAccountIds,
  );
  // Membership only — do not remount on lastPrice / feed status. Remounting
  // after a listing save drops the optimistic overlay and filter state.
  const fleetDataKey = fleetRowsMembershipKey(rows);
  const hasRows = rows.length > 0 || statements.length > 0;

  return (
    <CaptainPageHeaderSlotShell
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      titleBadge={
        <Suspense fallback={null}>
          <HouseholdPersonFilterChip />
        </Suspense>
      }
      description={t("shellDescription")}
      wide
      compact
      showDescription={hasRows}
      meta={
        <Suspense fallback={null}>
          <FleetPageMeta
            showFreshness={hasRows}
            initialSummary={marketFreshness}
            initialFxPairs={fxPairs}
            baseCurrency={baseCurrency}
          />
        </Suspense>
      }
    >
      <Suspense fallback={<FleetContentSkeleton />}>
        <FleetPageClient
          key={fleetDataKey}
          initialRows={rows}
          initialAccounts={accounts}
          knownInstruments={instruments}
          baseCurrency={baseCurrency}
          fxAsOf={fxAsOf}
          fxStale={fxStale}
          fxRateInfo={fxRateInfo}
          highlightSymbol={highlight}
          initialAccountIds={initialAccountIds}
          initialStatements={statements}
        />
      </Suspense>
    </CaptainPageHeaderSlotShell>
  );
}
