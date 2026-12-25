import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { BudgetRulesClient } from "@/components/captain/budget/budget-rules-client";
import { BudgetContentSkeleton } from "@/components/captain/captain-loading-skeletons";
import { getSession } from "@/lib/auth/session";
import {
  getBudgetRules,
  getBudgetRulesRecentAnalytics,
} from "@/lib/captain/budget/budget-rules";
import { loadBudgetRulesAssistantState } from "@/lib/captain/budget/budget-rules-zustand";
import { isoDateInTimeZone } from "@/lib/captain/budget/savings-goals-shared";
import {
  applyPlanLabelToFamilyEyebrow,
  getCaptainPlanEyebrowLabel,
} from "@/lib/captain/core/page-plan-eyebrow";
import { getCaptainProfile } from "@/lib/captain/profile";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.budgetRules");
  return { title: t("title"), description: t("description") };
}

type BudgetRulesPageProps = {
  searchParams: Promise<{
    rule?: string;
    edit?: string;
    focus?: string;
    person?: string;
  }>;
};

export default async function BudgetRulesPage({
  searchParams,
}: BudgetRulesPageProps) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const params = await searchParams;
  const deepLinkRuleId = params.rule?.trim() || null;
  const deepLinkEdit =
    params.edit === "1" || params.edit === "true" || params.edit === "yes";
  const deepLinkFocus =
    params.focus === "1" ||
    params.focus === "true" ||
    params.focus === "yes" ||
    // Default: focus when a rule id is present
    (deepLinkRuleId != null && params.focus !== "0");

  // Status window ends today in the captain's time zone (not the server's).
  const profile = await getCaptainProfile(userId);
  const todayIso = isoDateInTimeZone(new Date(), profile.timezone);
  const personFilter = parseHouseholdPersonFilter(params.person);
  const rulesRead = getBudgetRules(userId, personFilter);
  const [rules, analytics, { matchOrder, zustand }, t, planLabel] =
    await Promise.all([
      rulesRead,
      getBudgetRulesRecentAnalytics(userId, todayIso, personFilter, rulesRead),
      loadBudgetRulesAssistantState(userId, personFilter, {
        timezone: profile.timezone,
      }),
      getTranslations("pages.budgetRules"),
      getCaptainPlanEyebrowLabel(userId),
    ]);

  return (
    <Suspense fallback={<BudgetContentSkeleton variant="rules" />}>
      <BudgetRulesClient
        shell={{
          eyebrow: applyPlanLabelToFamilyEyebrow(t("eyebrow"), planLabel),
          title: t("title"),
          description: t("shellDescription"),
          infoTip: t("shellInfo"),
        }}
        initialRules={rules}
        initialAnalytics={analytics}
        matchOrderCount={matchOrder.count}
        matchOrderOwnerId={matchOrder.ownerId}
        zustand={zustand}
        deepLinkRuleId={deepLinkRuleId}
        deepLinkEdit={deepLinkEdit}
        deepLinkFocus={deepLinkFocus}
      />
    </Suspense>
  );
}
