import {
  FAMILY_WEALTH_COPY_KEYS,
  type FamilyWealthCopy,
  type FamilyWealthCopyKey,
  type FamilyWealthMessages,
} from "@/lib/captain/core/family-wealth-copy-keys";

export function loadFamilyWealthCopy(
  messages: Partial<FamilyWealthMessages>,
): FamilyWealthCopy {
  const copy = {} as FamilyWealthCopy;
  for (const key of FAMILY_WEALTH_COPY_KEYS) {
    copy[key] = messages[key] ?? key;
  }
  return copy;
}

export function formatFamilyWealthMessage(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    String(vars[key] ?? `{${key}}`),
  );
}

type FamilyWealthIntlTranslator = {
  /** Unformatted message templates — interpolation happens via formatFamilyWealthMessage. */
  raw: (key: FamilyWealthCopyKey) => string;
};

export function familyWealthCopyFromIntl(
  t: FamilyWealthIntlTranslator,
): FamilyWealthCopy {
  const messages = {} as FamilyWealthMessages;
  for (const key of FAMILY_WEALTH_COPY_KEYS) {
    messages[key] = t.raw(key);
  }
  return loadFamilyWealthCopy(messages);
}

/** Legacy `FAMILY_WEALTH_*` export names → message keys. */
export const FAMILY_WEALTH_LEGACY_EXPORTS: Record<string, FamilyWealthCopyKey> =
  {
    FAMILY_WEALTH_BRIDGE_EMPTY_TITLE: "bridgeEmptyTitle",
    FAMILY_WEALTH_BRIDGE_EMPTY_DESCRIPTION: "bridgeEmptyDescription",
    FAMILY_WEALTH_ENVELOPE_READY_LABEL: "envelopeReadyLabel",
    FAMILY_WEALTH_ENVELOPE_HINT_LINK: "envelopeHintLink",
    FAMILY_WEALTH_ENVELOPE_EXPLAINER: "envelopeExplainer",
    FAMILY_WEALTH_ENVELOPE_EXPLAINER_LABEL: "envelopeExplainerLabel",
    FAMILY_WEALTH_RECONCILE_ALL_CLEAR: "reconcileAllClear",
    FAMILY_WEALTH_RECONCILE_REVIEW_CTA: "reconcileReviewCta",
    FAMILY_WEALTH_FORECAST_DRIFT_LABEL: "forecastDriftLabel",
    FAMILY_WEALTH_HOUSEHOLD_SNAPSHOT_EXPORT: "householdSnapshotExport",
    FAMILY_WEALTH_HOUSEHOLD_SNAPSHOT_EXPORT_SUBTLE:
      "householdSnapshotExportSubtle",
    FAMILY_WEALTH_HOUSEHOLD_SNAPSHOT_EXPORTING: "householdSnapshotExporting",
    FAMILY_WEALTH_HOUSEHOLD_SNAPSHOT_EXPORT_DONE: "householdSnapshotExportDone",
    FAMILY_WEALTH_BUDGET_PAGE_DESCRIPTION: "budgetPageDescription",
    FAMILY_WEALTH_ACTUALS_PAGE_DESCRIPTION: "actualsPageDescription",
    FAMILY_WEALTH_BUDGET_WELCOME_TITLE: "budgetWelcomeTitle",
    FAMILY_WEALTH_BUDGET_WELCOME_BODY: "budgetWelcomeBody",
    FAMILY_WEALTH_ACTUALS_ONBOARDING: "actualsOnboarding",
    FAMILY_WEALTH_BUDGET_EMPTY_TITLE: "budgetEmptyTitle",
    FAMILY_WEALTH_BUDGET_EMPTY_DESCRIPTION: "budgetEmptyDescription",
    FAMILY_WEALTH_ACTUALS_EMPTY_DESCRIPTION: "actualsEmptyDescription",
    FAMILY_WEALTH_FORECAST_EMPTY_TITLE: "forecastEmptyTitle",
    FAMILY_WEALTH_FORECAST_EMPTY_DESCRIPTION: "forecastEmptyDescription",
    FAMILY_WEALTH_TRANSACTIONS_EMPTY_TITLE: "transactionsEmptyTitle",
    FAMILY_WEALTH_TRANSACTIONS_EMPTY_DESCRIPTION:
      "transactionsEmptyDescription",
    FAMILY_WEALTH_RECENT_ACTIVITY_DESCRIPTION: "recentActivityDescription",
    FAMILY_WEALTH_RULES_PAGE_DESCRIPTION: "rulesPageDescription",
    FAMILY_WEALTH_RULES_EMPTY_TITLE: "rulesEmptyTitle",
    FAMILY_WEALTH_RULES_EMPTY_DESCRIPTION: "rulesEmptyDescription",
    FAMILY_WEALTH_RULES_TOAST_REMOVED: "rulesToastRemoved",
    FAMILY_WEALTH_RULES_TOAST_PRIORITY: "rulesToastPriority",
    FAMILY_WEALTH_RULES_TOAST_NO_MATCH: "rulesToastNoMatch",
    FAMILY_WEALTH_RULE_SAVED_TOAST: "ruleSavedToast",
    FAMILY_WEALTH_RULE_SAVED_TOAST_DESCRIPTION: "ruleSavedToastDescription",
    FAMILY_WEALTH_SAVINGS_VS_INVESTING_PROMPT: "savingsVsInvestingPrompt",
    FAMILY_WEALTH_MONTHLY_RECAP_ACTUALS_CTA: "monthlyRecapActualsCta",
    FAMILY_WEALTH_MONTHLY_RECAP_REPORTS_CTA: "monthlyRecapReportsCta",
    FAMILY_WEALTH_MONTHLY_RECAP_TOP_CATEGORY_CTA: "monthlyRecapTopCategoryCta",
    FAMILY_WEALTH_MONTH_OVER_MONTH_SPENT_VS_LAST: "monthOverMonthSpentVsLast",
    FAMILY_WEALTH_MONTH_OVER_MONTH_SPENT_TEMPLATE:
      "monthOverMonthSpentTemplate",
    FAMILY_WEALTH_MONTH_OVER_MONTH_BETTER_THAN_LAST:
      "monthOverMonthBetterThanLast",
    FAMILY_WEALTH_MONTHLY_RECAP_TOP_CATEGORY_SPECIFIC:
      "monthlyRecapTopCategorySpecific",
    FAMILY_WEALTH_MONTH_OVER_MONTH_ON_TRACK_VS_PLAN:
      "monthOverMonthOnTrackVsPlan",
    FAMILY_WEALTH_HOUSEHOLD_CASH_VS_INVESTMENTS_PROMPT:
      "householdCashVsInvestmentsPrompt",
    FAMILY_WEALTH_BRIDGE_EYEBROW: "bridgeEyebrow",
    FAMILY_WEALTH_BRIDGE_TITLE: "bridgeTitle",
    FAMILY_WEALTH_BRIDGE_TITLE_HOUSEHOLD: "bridgeTitleHousehold",
    FAMILY_WEALTH_BRIDGE_TITLE_PORTFOLIO: "bridgeTitlePortfolio",
    FAMILY_WEALTH_BRIDGE_DESCRIPTION: "bridgeDescription",
    FAMILY_WEALTH_BRIDGE_DESCRIPTION_HOUSEHOLD: "bridgeDescriptionHousehold",
    FAMILY_WEALTH_BRIDGE_DESCRIPTION_PORTFOLIO: "bridgeDescriptionPortfolio",
    FAMILY_WEALTH_AI_BRIDGE_SCOPE_LABEL: "aiBridgeScopeLabel",
    FAMILY_WEALTH_BAR_EMPTY_LABEL: "barEmptyLabel",
    FAMILY_WEALTH_BAR_EMPTY_HINT: "barEmptyHint",
    FAMILY_WEALTH_ONBOARDING_TITLE: "onboardingTitle",
    FAMILY_WEALTH_ONBOARDING_TITLE_HOUSEHOLD: "onboardingTitleHousehold",
    FAMILY_WEALTH_ONBOARDING_BODY: "onboardingBody",
    FAMILY_WEALTH_ONBOARDING_BODY_HOUSEHOLD: "onboardingBodyHousehold",
    FAMILY_WEALTH_ONBOARDING_STEP_LOG: "onboardingStepLog",
    FAMILY_WEALTH_ONBOARDING_STEP_CASH: "onboardingStepCash",
    FAMILY_WEALTH_ONBOARDING_STEP_SETUP_CASH: "onboardingStepSetupCash",
    FAMILY_WEALTH_ONBOARDING_STEP_SETUP_PORTFOLIO:
      "onboardingStepSetupPortfolio",
    FAMILY_WEALTH_ONBOARDING_STEP_INVEST: "onboardingStepInvest",
    FAMILY_WEALTH_ONBOARDING_SKIP: "onboardingSkip",
    FAMILY_WEALTH_ONBOARDING_LOG_CTA: "onboardingLogCta",
    FAMILY_WEALTH_ONBOARDING_CASH_CTA: "onboardingCashCta",
    FAMILY_WEALTH_ONBOARDING_SETUP_CASH_CTA: "onboardingSetupCashCta",
    FAMILY_WEALTH_ONBOARDING_SETUP_PORTFOLIO_CTA: "onboardingSetupPortfolioCta",
    FAMILY_WEALTH_ONBOARDING_INVEST_CTA: "onboardingInvestCta",
    FAMILY_WEALTH_ONBOARDING_FIRST_SAVE_TOAST: "onboardingFirstSaveToast",
    FAMILY_WEALTH_ONBOARDING_COMPLETE_TOAST: "onboardingCompleteToast",
    FAMILY_WEALTH_LIVE_MOMENT_TITLE: "liveMomentTitle",
    FAMILY_WEALTH_LIVE_MOMENT_LEAD: "liveMomentLead",
    FAMILY_WEALTH_LIVE_MOMENT_CONTINUE: "liveMomentContinue",
    FAMILY_WEALTH_LIVE_MOMENT_READY_TO_ASSIGN: "liveMomentReadyToAssign",
    FAMILY_WEALTH_LIVE_MOMENT_FAMILY_WEALTH_LIVE: "liveMomentFamilyWealthLive",
    FAMILY_WEALTH_LIVE_MOMENT_CONNECTED: "liveMomentConnected",
    FAMILY_WEALTH_LIVE_MOMENT_HERO_FAMILY_WEALTH: "liveMomentHeroFamilyWealth",
    FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_LABEL: "householdOverviewLabel",
    FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_TITLE: "householdOverviewTitle",
    FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_ACTUALS_CTA: "householdOverviewActualsCta",
    FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_PLAN_CTA: "householdOverviewPlanCta",
    FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_INVEST_HINT: "householdOverviewInvestHint",
    FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_INVEST_LINK: "householdOverviewInvestLink",
    FAMILY_WEALTH_HOUSEHOLD_OVERVIEW_SETUP_ACCOUNT_LINK:
      "householdOverviewSetupAccountLink",
    FAMILY_WEALTH_ONBOARDING_CASH_HINT: "onboardingCashHint",
    FAMILY_WEALTH_EXPLAIN_MY_NUMBERS_LABEL: "explainMyNumbersLabel",
    FAMILY_WEALTH_EXPLAIN_MY_NUMBERS_INSTRUCTIONS:
      "explainMyNumbersInstructions",
  };

export function legacyFamilyWealthExports(
  copy: FamilyWealthCopy,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [legacy, key] of Object.entries(FAMILY_WEALTH_LEGACY_EXPORTS)) {
    out[legacy] = copy[key];
  }
  return out;
}
