import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { BudgetForecast } from "@/components/captain/budget/budget-forecast";
import { BudgetContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { getSession } from "@/lib/auth/session";
import { getBudgetPageData } from "@/lib/captain/budget";
import { budgetForecastPageRemountKey } from "@/lib/captain/budget/budget-page-remount-shared";
import {
  clampBudgetPeriodToData,
  parseBudgetPeriodFromParams,
} from "@/lib/captain/budget/budget-period-shared";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import {
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { loadHouseholdPersonGivenNames } from "@/lib/household/members";

type BudgetPageProps = {
  searchParams: Promise<{
    year?: string;
    month?: string;
    person?: string;
  }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.budget");
  return { title: t("title"), description: t("description") };
}

export default async function BudgetPage({ searchParams }: BudgetPageProps) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const params = await searchParams;
  const personFilter = parseHouseholdPersonFilter(params.person);
  const [
    { rows, years, defaultYear, defaultMonth },
    t,
    personNames,
    planLabel,
  ] = await Promise.all([
    getBudgetPageData(userId, personFilter),
    getTranslations("pages.budget"),
    loadHouseholdPersonGivenNames(userId),
    getCaptainPlanEyebrowLabel(userId),
  ]);

  const period = clampBudgetPeriodToData(
    parseBudgetPeriodFromParams(params, {
      year: defaultYear,
      month: defaultMonth,
    }),
    rows,
  );

  // Year only — do not key on rows.length (see budget-page-remount-shared).
  const dataKey = budgetForecastPageRemountKey(
    period.year,
    serializeHouseholdPersonFilter(personFilter),
  );
  return (
    <Suspense fallback={<BudgetContentSkeleton variant="overview" />}>
      <BudgetForecast
        key={dataKey}
        shell={{
          eyebrow: applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel),
          title: t("title"),
          description: t("shellDescription"),
        }}
        initialRows={rows}
        years={years}
        defaultYear={period.year}
        defaultMonth={period.month}
        personNames={personNames}
      />
    </Suspense>
  );
}
