import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { RealizedSummaryPanel } from "@/components/captain/realized-summary-panel";
import { ReportsExportHost } from "@/components/captain/reports/reports-export-host";
import { ReportsPlanGate } from "@/components/captain/reports/reports-plan-gate";
import { getSession } from "@/lib/auth/session";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getRealizedReportData } from "@/lib/captain/reports/realized-report";
import { canViewReports } from "@/lib/captain/reports/reports-access";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.reportsRealized");
  return { title: t("title"), description: t("description") };
}

export default async function RealizedReportPage({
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
    const gateT = await getTranslations("pages.reportsRealized");
    return <ReportsPlanGate userId={userId} pageTitle={gateT("title")} />;
  }

  const { person } = await searchParams;
  const personFilter = parseHouseholdPersonFilter(person);

  const [{ years, totals }, t, planLabel] = await Promise.all([
    getRealizedReportData(userId, personFilter),
    getTranslations("pages.reportsRealized"),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  return (
    <ReportsExportHost
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      reportId="realized"
      wide
      compact
    >
      <RealizedSummaryPanel years={years} totals={totals} />
    </ReportsExportHost>
  );
}
