import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DividendsReportPanel } from "@/components/captain/dividends-report-panel";
import { ReportsExportHost } from "@/components/captain/reports/reports-export-host";
import { ReportsPlanGate } from "@/components/captain/reports/reports-plan-gate";
import { getSession } from "@/lib/auth/session";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getCaptainProfile } from "@/lib/captain/profile";
import { getDividendsPageData } from "@/lib/captain/reports/dividends";
import { canViewReports } from "@/lib/captain/reports/reports-access";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.reportsDividends");
  return { title: t("title"), description: t("description") };
}

export default async function DividendsReportsPage({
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
    const gateT = await getTranslations("pages.reportsDividends");
    return <ReportsPlanGate userId={userId} pageTitle={gateT("title")} />;
  }

  const { person } = await searchParams;
  const personFilter = parseHouseholdPersonFilter(person);

  const [
    { rows, yearSummaries, totals, defaultYear, accounts },
    profile,
    t,
    planLabel,
  ] = await Promise.all([
    getDividendsPageData(userId, personFilter),
    getCaptainProfile(userId),
    getTranslations("pages.reportsDividends"),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  return (
    <ReportsExportHost
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      description={t("shellDescription")}
      reportId="dividends"
      wide
      compact
    >
      <DividendsReportPanel
        rows={rows}
        yearSummaries={yearSummaries}
        totals={totals}
        defaultYear={defaultYear}
        accounts={accounts}
        baseCurrency={profile.baseCurrency}
      />
    </ReportsExportHost>
  );
}
