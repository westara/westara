import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ClosedPositionsTable } from "@/components/captain/closed-positions-table";
import { ClosedReportKpiStrip } from "@/components/captain/closed-report-kpi-strip";
import { ReportsExportHost } from "@/components/captain/reports/reports-export-host";
import { ReportsPlanGate } from "@/components/captain/reports/reports-plan-gate";
import { getSession } from "@/lib/auth/session";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getCaptainProfile } from "@/lib/captain/profile";
import { getClosedPositionsPageData } from "@/lib/captain/reports/closed-positions";
import { canViewReports } from "@/lib/captain/reports/reports-access";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.reportsClosed");
  return { title: t("title"), description: t("description") };
}

export default async function ClosedReportsPage({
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
    const gateT = await getTranslations("pages.reportsClosed");
    return <ReportsPlanGate userId={userId} pageTitle={gateT("title")} />;
  }

  const { person } = await searchParams;
  const personFilter = parseHouseholdPersonFilter(person);

  const [
    { rows, totals, ytdTotals, ytdYear, years, accounts },
    profile,
    t,
    planLabel,
  ] = await Promise.all([
    getClosedPositionsPageData(userId, personFilter),
    getCaptainProfile(userId),
    getTranslations("pages.reportsClosed"),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  const defaultYear = years[0] ?? ytdYear;

  return (
    <ReportsExportHost
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      reportId="closed"
      wide
      compact
    >
      {totals.count > 0 ? (
        <ClosedReportKpiStrip
          totals={totals}
          ytdTotals={ytdTotals}
          ytdYear={ytdYear}
        />
      ) : null}
      <ClosedPositionsTable
        rows={rows}
        defaultYear={defaultYear}
        years={years}
        accounts={accounts}
        baseCurrency={profile.baseCurrency}
      />
    </ReportsExportHost>
  );
}
