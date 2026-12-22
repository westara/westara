import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { BenchmarkReportPanel } from "@/components/captain/reports/benchmark-report-panel";
import { ReportsExportHost } from "@/components/captain/reports/reports-export-host";
import { ReportsPlanGate } from "@/components/captain/reports/reports-plan-gate";
import { getSession } from "@/lib/auth/session";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getBenchmarkReportData } from "@/lib/captain/reports/benchmark-report";
import { canViewReports } from "@/lib/captain/reports/reports-access";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.reportsBenchmarks");
  return { title: t("title"), description: t("description") };
}

export default async function BenchmarkReportPage({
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
    const gateT = await getTranslations("pages.reportsBenchmarks");
    return <ReportsPlanGate userId={userId} pageTitle={gateT("title")} />;
  }

  const { person } = await searchParams;
  const personFilter = parseHouseholdPersonFilter(person);

  const [data, t, planLabel] = await Promise.all([
    getBenchmarkReportData(userId, personFilter),
    getTranslations("pages.reportsBenchmarks"),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  return (
    <ReportsExportHost
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      reportId="benchmarks"
      exportMenu={false}
      wide
      compact
    >
      <BenchmarkReportPanel key={`${person ?? "all"}`} data={data} />
    </ReportsExportHost>
  );
}
