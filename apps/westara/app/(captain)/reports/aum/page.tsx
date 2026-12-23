import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ReportsExportHost } from "@/components/captain/reports/reports-export-host";
import { ReportsPlanGate } from "@/components/captain/reports/reports-plan-gate";
import { YearEndAumPageClient } from "@/components/captain/year-end-aum-page-client";
import { getSession } from "@/lib/auth/session";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getCaptainProfile } from "@/lib/captain/profile";
import { resolveCaptainDisplayName } from "@/lib/captain/profile/user-display";
import {
  getLivePortfolioSnapshot,
  getYearEndAumReport,
} from "@/lib/captain/reports/aum-report";
import { canViewReports } from "@/lib/captain/reports/reports-access";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.reportsAum");
  return { title: t("title"), description: t("description") };
}

export default async function YearEndAumReportPage({
  searchParams,
}: {
  searchParams: Promise<{ person?: string }>;
}) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  if (!(await canViewReports(userId))) {
    const gateT = await getTranslations("pages.reportsAum");
    return <ReportsPlanGate userId={userId} pageTitle={gateT("title")} />;
  }

  const { person } = await searchParams;
  const personFilter = parseHouseholdPersonFilter(person);

  const [
    { rows, summary, chartSeries, snapshotYear },
    liveSnapshot,
    profile,
    t,
    planLabel,
  ] = await Promise.all([
    getYearEndAumReport(userId, personFilter),
    getLivePortfolioSnapshot(userId, personFilter),
    getCaptainProfile(userId),
    getTranslations("pages.reportsAum"),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  const captainName = resolveCaptainDisplayName({
    displayName: session.user?.name,
    email: session.user?.email ?? "",
  });

  return (
    <ReportsExportHost
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      reportId="aum"
      wide
      compact
    >
      <YearEndAumPageClient
        rows={rows}
        summary={summary}
        chartSeries={chartSeries}
        liveSnapshot={liveSnapshot}
        snapshotYear={snapshotYear}
        captainName={captainName}
        baseCurrency={profile.baseCurrency}
      />
    </ReportsExportHost>
  );
}
