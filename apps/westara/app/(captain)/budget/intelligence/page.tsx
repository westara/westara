/**
 * Frozen destination. Do not grow features (docs/ai-contract.md Slice A1).
 * Not part of Ask Westara.
 */
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { BudgetContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdIntelligenceHub } from "@/components/captain/intelligence/household-intelligence-hub";
import { getSession } from "@/lib/auth/session";
import { getBudgetPageData } from "@/lib/captain/budget";
import {
  currentBudgetCalendarPeriod,
  parseBudgetPeriodFromParams,
} from "@/lib/captain/budget/budget-period-shared";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getXaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration";
import { captainDisplayNameFromEmail } from "@/lib/captain/profile/user-display";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.budgetIntelligence");
  return { title: t("title"), description: t("description") };
}

type BudgetIntelligencePageProps = {
  searchParams: Promise<{
    year?: string;
    month?: string;
  }>;
};

export default async function BudgetIntelligencePage({
  searchParams,
}: BudgetIntelligencePageProps) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) return null;

  const params = await searchParams;
  const calendar = currentBudgetCalendarPeriod();
  const [budget, xai, t, planLabel] = await Promise.all([
    getBudgetPageData(userId),
    getXaiIntegrationStatus(userId),
    getTranslations("pages.budgetIntelligence"),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  // Prefer the live calendar month so the analyst opens on "now"
  // (even if no budget rows exist yet).
  const period = parseBudgetPeriodFromParams(params, calendar);

  const dataYears = budget.years.map((y) => y.year);
  const hubYears = Array.from(new Set([calendar.year, ...dataYears])).sort(
    (a, b) => b - a,
  );

  const captainName =
    session?.user?.name?.trim() ||
    captainDisplayNameFromEmail(session?.user?.email ?? "captain@example.com");

  const xaiStatus = {
    configured: xai.configured,
    keySource: xai.keySource,
    grokIncludedWithPlan: xai.grokIncludedWithPlan,
    platformGrokEnabled: xai.platformGrokEnabled,
  };

  return (
    <CaptainPageShell
      eyebrow={applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel)}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      wide
      compact
      showDescription
    >
      <Suspense fallback={<BudgetContentSkeleton variant="intelligence" />}>
        <HouseholdIntelligenceHub
          key={`${period.year}-${period.month}`}
          captainName={captainName}
          years={hubYears}
          defaultYear={period.year}
          defaultMonth={period.month}
          xaiStatus={xaiStatus}
        />
      </Suspense>
    </CaptainPageShell>
  );
}
