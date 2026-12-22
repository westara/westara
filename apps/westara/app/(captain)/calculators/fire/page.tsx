import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { CalculatorsPageHost } from "@/components/captain/calculators/calculators-page-host";
import { FireReportPanel } from "@/components/captain/calculators/fire-report-panel";
import { ReportsPlanGate } from "@/components/captain/reports/reports-plan-gate";
import { getSession } from "@/lib/auth/session";
import { getFireReportData } from "@/lib/captain/calculators/fire-report";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { canViewReports } from "@/lib/captain/reports/reports-access";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.calculatorsFire");
  return { title: t("title"), description: t("description") };
}

export default async function FireReportPage({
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
    const gateT = await getTranslations("pages.calculatorsFire");
    return (
      <ReportsPlanGate
        userId={userId}
        pageTitle={gateT("title")}
        eyebrow={gateT("eyebrow")}
        source="calculators_gate"
      />
    );
  }

  const { person } = await searchParams;
  const personFilter = parseHouseholdPersonFilter(person);

  const [data, t, planLabel] = await Promise.all([
    getFireReportData(userId, personFilter),
    getTranslations("pages.calculatorsFire"),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  return (
    <CalculatorsPageHost
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
    >
      <FireReportPanel key={`${person ?? "all"}`} data={data} />
    </CalculatorsPageHost>
  );
}
