import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { ReportsOverview } from "@/components/captain/reports/reports-overview";
import { ReportsPageClient } from "@/components/captain/reports-page-client";
import { getSession } from "@/lib/auth/session";
import { getAccountsSettings } from "@/lib/captain/accounts";
import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";
import { resolveCaptainDisplayName } from "@/lib/captain/profile/user-display";
import { canAccessRadarPreviewServer } from "@/lib/captain/radar/radar-preview-access";
import { getRecentWatchlistStockScans } from "@/lib/captain/radar/watchlist-stock-scan";
import { loadReportDownload } from "@/lib/captain/reports/report-download";
import { parseReportDownloadRequest } from "@/lib/captain/reports/report-download-shared";
import { canViewReports } from "@/lib/captain/reports/reports-access";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reports.hub");
  return { title: t("title"), description: t("description") };
}

type ReportsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * Berichte: every PDF on one page. Opening it reads no report. A click comes
 * back here with `?pdf=`, and only that report is read, after the plan check.
 */
export default async function ReportsPage({ searchParams }: ReportsPageProps) {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) return null;

  const [params, t] = await Promise.all([
    searchParams,
    getTranslations("reports.hub"),
  ]);
  const currentYear = new Date().getFullYear();
  const choices = (await canViewReports(userId))
    ? await loadReportChoices({
        userId,
        params,
        currentYear,
        captainName: resolveCaptainDisplayName({
          displayName: session.user?.name,
          email: session.user?.email ?? "",
        }),
      })
    : NO_CHOICES;

  return (
    <CaptainPageShell
      className="reports-phone-page"
      title={t("title")}
      titleBadge={
        <Suspense fallback={null}>
          <HouseholdPersonFilterChip />
        </Suspense>
      }
      description={t("description")}
      wide
      compact
      showDescription
    >
      <ReportsPageClient>
        <ReportsOverview currentYear={currentYear} {...choices} />
      </ReportsPageClient>
    </CaptainPageShell>
  );
}

const NO_CHOICES = { accounts: [], analysisHref: null, payload: null };

async function loadReportChoices({
  userId,
  params,
  currentYear,
  captainName,
}: {
  userId: string;
  params: Record<string, string | string[] | undefined>;
  currentYear: number;
  captainName: string;
}) {
  const person = typeof params.person === "string" ? params.person : undefined;
  const request = parseReportDownloadRequest(params, currentYear);
  const [accounts, scans, radar, payload] = await Promise.all([
    getAccountsSettings(userId, parseHouseholdPersonFilter(person)),
    getRecentWatchlistStockScans(userId, 1),
    canAccessRadarPreviewServer(userId),
    request
      ? loadReportDownload({ userId, captainName, person, request })
      : null,
  ]);
  return {
    accounts: accounts
      .filter((row) => accountTypeFeedsActuals(row.accountType))
      .map(({ id, name }) => ({ id, name })),
    analysisHref:
      scans.length > 0 ? null : radar ? "/radar" : "/budget/intelligence",
    payload,
  };
}
