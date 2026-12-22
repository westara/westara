/** Client-safe local AI Insights copy — loaded from messages/{locale}.json. */

import type { CaptainLocale } from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

export type AiLocalInsightsActionsCopy = {
  openActuals: string;
  openBudget: string;
  importWorkbook: string;
  askGrokMore: string;
  askGrok: string;
  reviewSpending: string;
  familySpending: string;
  logTrade: string;
  addPortfolioAccount: string;
  householdPlan: string;
  budgetRules: string;
  openFleet: string;
  scanRadar: string;
  openRadar: string;
  viewPosition: string;
};

export type AiLocalInsightsCopy = {
  actions: AiLocalInsightsActionsCopy;
  budget: Record<string, string>;
  bridge: Record<string, string>;
  fleet: Record<string, string>;
};

const FALLBACK_EN: AiLocalInsightsCopy = {
  actions: {
    openActuals: "Open Income & expenses",
    openBudget: "Open Budget",
    importWorkbook: "Import workbook",
    askGrokMore: "Ask Grok more",
    askGrok: "Ask Grok",
    reviewSpending: "Review spending",
    familySpending: "Family spending",
    logTrade: "Log a trade",
    addPortfolioAccount: "Add portfolio account",
    householdPlan: "Household plan",
    budgetRules: "Budget rules",
    openFleet: "Open fleet",
    scanRadar: "Scan radar",
    openRadar: "Open radar",
    viewPosition: "View position",
  },
  budget: {
    emptyHeadline: "No budget lines for {period} yet",
    emptyTitle: "Start tracking",
    emptySummary:
      "Log income or spending on Income & expenses, import a bank statement or workbook — then Build plan on Budget for a year forecast.",
    underPlanTitle: "Under plan",
    overPlanTitle: "Over plan",
    onPlanTitle: "On plan",
    underPlanSummary: "Actual spend is {delta}\u00a0% below plan for {period}.",
    overPlanSummary:
      "Actual spend is {spendRate}\u00a0% of plan — review categories running hot.",
    onPlanSummary:
      "Spend is tracking close to plan at {spendRate}\u00a0% of budget.",
    spendDetail: "Planned {planned} · Actual {actual}",
    askBudgetPrompt:
      "Review my {period} household budget. Planned {planned}, actual {actual}. What should I watch?",
    topCategoryTitle: "{category} leads spend",
    topCategorySummary:
      "{category} accounts for {share}\u00a0% of {period} actuals ({amount}).",
    topCategoryDetail: "{spentPct}\u00a0% of its planned {planned}",
    overspendTitle: "Categories over plan",
    overspendSummaryOne: "{count} category is above planned spend — {names}.",
    overspendSummaryMany:
      "{count} categories are above planned spend — {names}.",
    momTitle: "Month-over-month",
    momTitleYear: "Latest months",
    momUpSummary:
      "Actual spend rose {mom}\u00a0% vs {prev} ({prevAmount} → {currAmount}).",
    momDownSummary:
      "Actual spend fell {mom}\u00a0% vs {prev} — nice discipline.",
    momPrompt: "Explain my budget trend from {prev} to {curr} in {year}.",
    momPromptFocus:
      "Explain my budget trend from {prev} to {curr} in {year}. Focus only on category {category}.",
    headlineUnder: "{period}: {variance} vs plan",
    headlineOver: "{period}: {variance} over plan",
    topPayeeTitle: "{payee} is a top payee",
    topPayeeSummary:
      "{payee} in {category} totals {amount} ({count}×) for {period}.",
    nextStepTitle: "Next step",
    nextStepSummary: "Open Income & expenses for {period} and pick one review.",
    nextStepSummaryCategory:
      "Review {category} on Income & expenses for {period} — one quiet check.",
  },
  bridge: {
    emptyHeadline: "Your wealth picture starts here",
    emptyTitle: "Connect household or investments",
    emptySummaryWithPortfolio:
      "Log spending on Income & expenses or log a trade in Activity — we'll show everything in one place.",
    emptySummaryNoPortfolio:
      "Log spending on Income & expenses or add a portfolio account under Accounts — then log trades land in the right place.",
    savingsTitle: "Savings vs investing",
    savingsSummary:
      "About {cashShare}\u00a0% of total wealth is in cash ({cash}) and {investShare}\u00a0% in investments — a simple pulse on balance this month.",
    savingsPromptSuffix: " Keep it encouraging and practical.",
    readyTitle: "Money ready to assign",
    readyPositive:
      "{amount} left to budget after planned envelopes this month.",
    readyNegative:
      "Planned spending runs {amount} ahead of cash — rebalance one category.",
    readyPromptSuffix: " Keep it plain and clear.",
    householdOnlyHeadline: "Household is aboard — investments can join next",
    dayTitle: "Today's move",
    dayUp: "Portfolio up {pct}\u00a0% on the session.",
    dayDown: "Portfolio down {pct}\u00a0% on the session.",
    dayDetail: "AUM {aum} · BTC weight {btc}\u00a0%",
    dayPrompt:
      "Summarize my equity weights and which holdings drove today's move in plain language.",
    momentumTitle: "Fleet momentum",
    momentumSummary:
      "Average momentum score is {score}/100 across {count} positions.",
    headline: "Family wealth · {aum}",
  },
  fleet: {
    emptyHeadline: "Fleet is empty",
    emptyTitle: "No positions aboard",
    emptySummaryWithPortfolio:
      "Log a trade to see allocation, momentum, and per-share analytics.",
    emptySummaryNoPortfolio:
      "Add a broker or portfolio account under Accounts first — then log trades to build the fleet.",
    largestTitle: "Largest position",
    largestSummary: "{symbol} is {weight}\u00a0% of fleet market value.",
    strongTitle: "Momentum leader",
    strongSummary: "{symbol} scores {score}/100 — worth monitoring for adds.",
    weakTitle: "Momentum laggard",
    weakSummary:
      "{symbol} at {score}/100 — review conviction or trim candidates.",
    weakPrompt: "Should I trim or hold {symbol} given momentum {score}?",
    headlineOne: "1 position on deck",
    headlineMany: "{count} positions on deck",
  },
};

function asLocalCopy(raw: unknown): AiLocalInsightsCopy | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<AiLocalInsightsCopy>;
  if (!o.actions || !o.budget || !o.bridge || !o.fleet) return null;
  return {
    actions: { ...FALLBACK_EN.actions, ...o.actions },
    budget: { ...FALLBACK_EN.budget, ...o.budget },
    bridge: { ...FALLBACK_EN.bridge, ...o.bridge },
    fleet: { ...FALLBACK_EN.fleet, ...o.fleet },
  };
}

export function loadAiLocalInsightsCopy(
  locale: CaptainLocale = "en",
): AiLocalInsightsCopy {
  const root = productMessagesForLocale(locale) as {
    aiInsights?: { local?: unknown };
  };
  return asLocalCopy(root.aiInsights?.local) ?? FALLBACK_EN;
}

export const EN_AI_LOCAL_INSIGHTS_COPY = loadAiLocalInsightsCopy("en");

export function tLocal(
  copy: AiLocalInsightsCopy,
  section: "budget" | "bridge" | "fleet",
  key: string,
  vars?: Record<string, string | number>,
): string {
  const template = copy[section][key] ?? FALLBACK_EN[section][key] ?? key;
  return vars ? formatMessage(template, vars) : template;
}
