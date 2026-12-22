import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { CalculatorsPageHost } from "@/components/captain/calculators/calculators-page-host";
import { LoanCalculatorPanel } from "@/components/captain/calculators/loan-calculator-panel";
import { ReportsPlanGate } from "@/components/captain/reports/reports-plan-gate";
import { getSession } from "@/lib/auth/session";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { canViewReports } from "@/lib/captain/reports/reports-access";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.calculatorsLoan");
  return { title: t("title"), description: t("description") };
}

/** Reads no household data: every figure comes from what the captain types. */
export default async function LoanCalculatorPage() {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  if (!(await canViewReports(userId))) {
    const gateT = await getTranslations("pages.calculatorsLoan");
    return (
      <ReportsPlanGate
        userId={userId}
        pageTitle={gateT("title")}
        eyebrow={gateT("eyebrow")}
        source="calculators_gate"
      />
    );
  }

  const [t, planLabel] = await Promise.all([
    getTranslations("pages.calculatorsLoan"),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  return (
    <CalculatorsPageHost
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      showPersonFilter={false}
    >
      <LoanCalculatorPanel />
    </CalculatorsPageHost>
  );
}
