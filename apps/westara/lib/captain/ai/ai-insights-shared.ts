/** Client-safe AI Insights types and local fallbacks. */

import { AI_DISCLAIMER } from "@/lib/captain/ai/ai-assistant-shared";
import { aggregateTopPayeesForInsights } from "@/lib/captain/ai/ai-budget-insights-tx-context-shared";
import { AI_EQUITY_PRIVACY_RULES } from "@/lib/captain/ai/ai-equity-context-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import {
  buildCategoryBreakdown,
  buildMonthlyTrend,
  filterBudgetByYear,
  filterBudgetByYearMonth,
  monthLabel,
  periodLabel,
  summarizeMonthTotals,
  yearPeriodLabel,
} from "@/lib/captain/budget/budget-shared";

/** Cache / context sentinel: budget insights for full year (no single month). */
export const AI_INSIGHTS_YEAR_SCOPE_MONTH = 0;

import {
  type AiLocalInsightsCopy,
  EN_AI_LOCAL_INSIGHTS_COPY,
  tLocal,
} from "@/lib/captain/ai/ai-local-insights-copy-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import {
  EN_FAMILY_WEALTH_COPY_EXPORT,
  FAMILY_WEALTH_HOUSEHOLD_CASH_VS_INVESTMENTS_PROMPT,
  FAMILY_WEALTH_SAVINGS_VS_INVESTING_PROMPT,
} from "@/lib/captain/core/family-wealth-copy-shared";
import {
  FAMILY_WEALTH_ACCOUNTS_HREF,
  isBareLogbookCreateHref,
  rewriteInvestCaptureHref,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import { formatMoney, formatSignedMoney } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export type AiInsightScope = "budget" | "bridge" | "fleet";

/** Bridge insights may cite family treasury EUR from context — unlike fleet/chat. */
export const AI_BRIDGE_INSIGHTS_PRIVACY_RULES = [
  "Use treasury and household EUR figures from the family overview when discussing cash, savings, and plan vs actual.",
  "For individual equity positions use weight percentages only — never invent quantities or account names.",
  "Never invent currency amounts not present in the context below.",
] as const;

export function privacyRulesForInsightsScope(scope: AiInsightScope): string[] {
  if (scope === "budget") return [];
  if (scope === "bridge") {
    return AI_BRIDGE_INSIGHTS_PRIVACY_RULES.map((rule) => `- ${rule}`);
  }
  return AI_EQUITY_PRIVACY_RULES.map((rule) => `- ${rule}`);
}

export type AiInsightTone = "positive" | "neutral" | "warning" | "highlight";

export type AiInsightActionKind = "link" | "ai_followup";

export type AiInsightAction = {
  label: string;
  kind: AiInsightActionKind;
  href?: string;
  prompt?: string;
};

export type AiInsightCard = {
  id: string;
  tone: AiInsightTone;
  title: string;
  summary: string;
  detail?: string | null;
  actions: AiInsightAction[];
};

export type AiInsightsResult = {
  headline: string;
  periodLabel?: string | null;
  cards: AiInsightCard[];
  source: "grok" | "local";
  /** Thumbs feedback fingerprint (no PII). */
  feedbackFingerprint?: string;
  /** Set when SaaS captain gets local fallback because ai_insights is plan-locked. */
  planUpgradeFriction?: "ai_insights" | null;
};

export type AiInsightsRequest = {
  scope: AiInsightScope;
  year?: number;
  month?: number;
  /** When true, bypass cached Grok briefing (regenerate button). */
  forceRefresh?: boolean;
  /**
   * Budget only: focus briefing on a canonical category (Actuals filter).
   * Skips shared period cache so generic month briefings stay clean.
   */
  focusCategory?: string | null;
};

/** @deprecated UI uses the shared short line (`aiShared.*`), once per view. */
export const AI_INSIGHTS_DISCLAIMER = AI_DISCLAIMER;

export function aiInsightScopeLabels(
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): Record<AiInsightScope, string> {
  return {
    budget: copy.aiInsightsScopeBudget,
    bridge: copy.aiBridgeScopeLabel,
    fleet: copy.aiInsightsScopeFleet,
  };
}

/** English defaults — use useAiInsightScopeLabels() in client UI. */
export const AI_INSIGHT_SCOPE_LABELS = aiInsightScopeLabels();

export const CAPTAIN_OPEN_INSIGHTS_EVENT = "captain:open-insights";

export type CaptainOpenInsightsDetail = {
  scope: AiInsightScope;
  year?: number;
  month?: number;
  /** Budget Actuals filter — passed through to the insights API (canonical EN). */
  focusCategory?: string | null;
  /** Localized label for sheet chrome only. */
  focusCategoryLabel?: string | null;
};

/** Captain app routes Grok may link to from insight actions. */
export const AI_INSIGHT_ALLOWED_HREF_PREFIXES = [
  "/budget",
  "/bridge",
  "/fleet",
  "/radar",
  "/log",
  "/import",
  "/accounts",
  "/reports",
  "/settings",
  "/help",
] as const;

/** Allow only same-origin relative captain paths (blocks open redirects). */
export function sanitizeInsightHref(href: string | undefined): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;

  const pathOnly = trimmed.split(/[?#]/)[0] ?? trimmed;
  const allowed = AI_INSIGHT_ALLOWED_HREF_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`),
  );
  return allowed ? trimmed : null;
}

export function slugifyInsightId(id: string): string {
  const slug = id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug || "insight";
}

export { requestCaptainAiInsights } from "@/lib/captain/ai/request-captain-ai-insights-client";

export type LocalBudgetInsightsOptions = {
  /** Actuals line-items for payee / unusual context. */
  transactions?: readonly {
    date: string;
    payee: string;
    amount: number;
    flow: "income" | "expense";
    category: string;
    importHash?: string | null;
    bankPayee?: string | null;
  }[];
  focusCategory?: string | null;
  currency?: string;
  /** BCP-47 format locale for month labels (e.g. `de-DE`); defaults to English. */
  formatLocale?: string;
};

/**
 * Local budget briefing — win / watch / next when data allows.
 * Mirrors Grok card jobs so fallback still feels coach-like.
 */
export function buildLocalBudgetInsights(
  rows: BudgetEntryRow[],
  year: number,
  month?: number | null,
  copy: AiLocalInsightsCopy = EN_AI_LOCAL_INSIGHTS_COPY,
  options?: LocalBudgetInsightsOptions,
): AiInsightsResult {
  const currency = options?.currency?.trim() || DEFAULT_PORTFOLIO_BASE;
  const money = (value: number) => formatMoney(value, currency, true);
  const signedMoney = (value: number) => formatSignedMoney(value, currency);
  const yearScope = month == null || month === AI_INSIGHTS_YEAR_SCOPE_MONTH;
  const focus = options?.focusCategory?.trim() || null;
  let entries = yearScope
    ? filterBudgetByYear(rows, year)
    : filterBudgetByYearMonth(rows, year, month as number);
  if (focus) {
    entries = entries.filter((e) => e.category === focus);
  }
  const period = yearScope
    ? yearPeriodLabel(year)
    : periodLabel(year, month as number);
  const periodPhrase = yearScope ? String(year) : monthLabel(month as number);
  const totals = summarizeMonthTotals(entries);
  const categories = buildCategoryBreakdown(entries);
  // MoM must match focus scope — never claim household trend under a category headline.
  const trendSourceRows = focus
    ? rows.filter((r) => r.category === focus)
    : rows;
  const trend = buildMonthlyTrend(trendSourceRows, year, options?.formatLocale);
  const cards: AiInsightCard[] = [];
  const monthParam = yearScope ? "all" : String(month);
  const actualsHref = focus
    ? `/budget/spend?year=${year}&month=${monthParam}&category=${encodeURIComponent(focus)}`
    : yearScope
      ? `/budget/spend?year=${year}&month=all`
      : `/budget/spend?year=${year}&month=${month}`;
  const a = copy.actions;

  if (entries.length === 0) {
    return {
      headline: tLocal(copy, "budget", "emptyHeadline", { period }),
      periodLabel: period,
      source: "local",
      cards: [
        {
          id: "budget-empty",
          tone: "neutral",
          title: tLocal(copy, "budget", "emptyTitle"),
          summary: tLocal(copy, "budget", "emptySummary"),
          actions: [
            { label: a.openActuals, kind: "link", href: actualsHref },
            { label: a.openBudget, kind: "link", href: "/budget" },
            {
              label: a.importWorkbook,
              kind: "link",
              href: "/import",
            },
          ],
        },
      ],
    };
  }

  const planned = money(totals.planned);
  const actual = money(totals.actual);
  const spendRate = totals.spentPct;
  const underPlan = spendRate != null && spendRate < 100;

  // --- WIN card ---
  if (spendRate != null && underPlan) {
    const delta = Math.abs(Math.round(100 - spendRate));
    cards.push({
      id: "budget-spend-rate",
      tone: "positive",
      title: tLocal(copy, "budget", "underPlanTitle"),
      summary: tLocal(copy, "budget", "underPlanSummary", {
        delta,
        period: periodPhrase,
      }),
      detail: tLocal(copy, "budget", "spendDetail", { planned, actual }),
      actions: [
        { label: a.openActuals, kind: "link", href: actualsHref },
        {
          label: a.askGrokMore,
          kind: "ai_followup",
          prompt: tLocal(copy, "budget", "askBudgetPrompt", {
            period,
            planned,
            actual,
          }),
        },
      ],
    });
  } else if (trend.length >= 2) {
    const prev = trend[trend.length - 2];
    const curr = trend[trend.length - 1];
    const monthMatches =
      yearScope ||
      (curr != null && typeof month === "number" && curr.month === month);
    if (prev && curr && monthMatches && prev.actual > 0) {
      const mom = ((curr.actual - prev.actual) / prev.actual) * 100;
      if (mom <= -3) {
        const momPrompt = focus
          ? tLocal(copy, "budget", "momPromptFocus", {
              prev: prev.label,
              curr: curr.label,
              year,
              category: focus,
            })
          : tLocal(copy, "budget", "momPrompt", {
              prev: prev.label,
              curr: curr.label,
              year,
            });
        cards.push({
          id: "budget-mom",
          tone: "positive",
          title: yearScope
            ? tLocal(copy, "budget", "momTitleYear")
            : tLocal(copy, "budget", "momTitle"),
          summary: tLocal(copy, "budget", "momDownSummary", {
            mom: Math.abs(mom).toFixed(0),
            prev: prev.label,
          }),
          actions: [
            {
              label: a.askGrokMore,
              kind: "ai_followup",
              prompt: momPrompt,
            },
          ],
        });
      }
    }
  }

  // Under-plan category as win when no spend-rate win yet
  if (cards.length === 0) {
    const underCat = categories.find(
      (c) =>
        c.flow === "expense" &&
        c.planned > 0 &&
        c.spentPct != null &&
        c.spentPct < 95,
    );
    if (underCat) {
      cards.push({
        id: "budget-spend-rate",
        tone: "positive",
        title: tLocal(copy, "budget", "underPlanTitle"),
        summary: tLocal(copy, "budget", "topCategorySummary", {
          category: underCat.category,
          share: underCat.sharePct.toFixed(1),
          period: periodPhrase,
          amount: money(underCat.actual),
        }),
        detail: tLocal(copy, "budget", "topCategoryDetail", {
          spentPct: Math.round(underCat.spentPct ?? 0),
          planned: money(underCat.planned),
        }),
        actions: [
          {
            label: a.reviewSpending,
            kind: "link",
            href: `/budget/spend?year=${year}&month=${monthParam}&category=${encodeURIComponent(underCat.category)}`,
          },
        ],
      });
    } else if (spendRate != null) {
      // On/over plan still surface spend rate as neutral/warning win-slot
      cards.push({
        id: "budget-spend-rate",
        tone: spendRate > 110 ? "warning" : "neutral",
        title:
          spendRate > 110
            ? tLocal(copy, "budget", "overPlanTitle")
            : tLocal(copy, "budget", "onPlanTitle"),
        summary:
          spendRate > 110
            ? tLocal(copy, "budget", "overPlanSummary", {
                spendRate: Math.round(spendRate),
              })
            : tLocal(copy, "budget", "onPlanSummary", {
                spendRate: Math.round(spendRate),
              }),
        detail: tLocal(copy, "budget", "spendDetail", { planned, actual }),
        actions: [
          { label: a.openActuals, kind: "link", href: actualsHref },
          { label: a.openBudget, kind: "link", href: "/budget" },
        ],
      });
    }
  }

  // --- WATCH card ---
  const overspend = categories.filter(
    (c) => c.spentPct != null && c.spentPct > 105,
  );
  const txs = options?.transactions ?? [];
  const topPayees = aggregateTopPayeesForInsights(
    focus ? txs.filter((t) => t.category === focus) : txs,
    5,
  );
  const topExpensePayee = topPayees.find((p) => p.flow === "expense");

  const firstOver = overspend[0];
  if (firstOver) {
    const names = overspend
      .slice(0, 3)
      .map((c) => c.category)
      .join(", ");
    cards.push({
      id: "budget-overspend",
      tone: "warning",
      title: tLocal(copy, "budget", "overspendTitle"),
      summary: tLocal(
        copy,
        "budget",
        overspend.length === 1 ? "overspendSummaryOne" : "overspendSummaryMany",
        { count: overspend.length, names },
      ),
      detail: tLocal(copy, "budget", "spendDetail", {
        planned: money(firstOver.planned),
        actual: money(firstOver.actual),
      }),
      actions: [
        {
          label: a.reviewSpending,
          kind: "link",
          href: `/budget/spend?year=${year}&month=${monthParam}&category=${encodeURIComponent(firstOver.category)}`,
        },
      ],
    });
  } else if (topExpensePayee && topExpensePayee.total > 0) {
    cards.push({
      id: "budget-top-category",
      tone: "highlight",
      title: tLocal(copy, "budget", "topPayeeTitle", {
        payee: topExpensePayee.payee,
      }),
      summary: tLocal(copy, "budget", "topPayeeSummary", {
        payee: topExpensePayee.payee,
        category: topExpensePayee.category,
        amount: money(topExpensePayee.total),
        count: topExpensePayee.count,
        period: periodPhrase,
      }),
      detail: topExpensePayee.category,
      actions: [
        {
          label: a.reviewSpending,
          kind: "link",
          href: `/budget/spend?year=${year}&month=${monthParam}&category=${encodeURIComponent(topExpensePayee.category)}`,
        },
      ],
    });
  } else {
    const top = categories.find((c) => c.flow === "expense") ?? categories[0];
    if (top) {
      cards.push({
        id: "budget-top-category",
        tone: "highlight",
        title: tLocal(copy, "budget", "topCategoryTitle", {
          category: top.category,
        }),
        summary: tLocal(copy, "budget", "topCategorySummary", {
          category: top.category,
          share: top.sharePct.toFixed(1),
          period: periodPhrase,
          amount: money(top.actual),
        }),
        detail:
          top.spentPct != null
            ? tLocal(copy, "budget", "topCategoryDetail", {
                spentPct: Math.round(top.spentPct),
                planned: money(top.planned),
              })
            : undefined,
        actions: [
          {
            label: a.reviewSpending,
            kind: "link",
            href: `/budget/spend?year=${year}&month=${monthParam}&category=${encodeURIComponent(top.category)}`,
          },
        ],
      });
    }
  }

  // --- NEXT card ---
  const nextCategory =
    focus ??
    overspend[0]?.category ??
    categories.find((c) => c.flow === "expense")?.category ??
    null;
  const nextHref = nextCategory
    ? `/budget/spend?year=${year}&month=${monthParam}&category=${encodeURIComponent(nextCategory)}`
    : actualsHref;
  cards.push({
    id: "budget-next",
    tone: "neutral",
    title: tLocal(copy, "budget", "nextStepTitle"),
    summary: nextCategory
      ? tLocal(copy, "budget", "nextStepSummaryCategory", {
          category: nextCategory,
          period: periodPhrase,
        })
      : tLocal(copy, "budget", "nextStepSummary", {
          period: periodPhrase,
        }),
    actions: [
      { label: a.openActuals, kind: "link", href: nextHref },
      { label: a.openBudget, kind: "link", href: "/budget" },
    ],
  });

  const variance = signedMoney(totals.variance);
  const headline =
    totals.variance <= 0
      ? tLocal(copy, "budget", "headlineUnder", { period, variance })
      : tLocal(copy, "budget", "headlineOver", { period, variance });

  // Prefer win → watch → next (max 3)
  const ordered: AiInsightCard[] = [];
  for (const id of [
    "budget-spend-rate",
    "budget-mom",
    "budget-overspend",
    "budget-top-category",
    "budget-next",
  ]) {
    const card = cards.find((c) => c.id === id);
    if (card && !ordered.some((o) => o.id === card.id)) ordered.push(card);
    if (ordered.length >= 3) break;
  }

  return {
    headline: focus ? `${period} · ${focus}` : headline,
    periodLabel: period,
    source: "local",
    cards: ordered.slice(0, 3),
  };
}

export type LocalBridgeHouseholdInsight = {
  hasHousehold: boolean;
  envelopeAvailable: number | null;
  cashOnHand: number | null;
  netCashFlow: number | null;
  rulesHitRatePct: number | null;
};

export type LocalBridgeInsightInput = {
  totalAum: number;
  dayChangePct: number | null;
  btcWeightPct: number;
  momentumAvg: number | null;
  positionCount: number;
  cashPct?: number;
  household?: LocalBridgeHouseholdInsight;
  /** Trade-capable fleet account present — gates bare logbook create CTAs. */
  hasPortfolioAccount?: boolean;
  /**
   * When true (ops staff), momentum CTAs deep-link to Radar.
   * Default false — Radar is coming soon for general captains.
   */
  showRadarPreview?: boolean;
  currency?: string;
};

function investCaptureAction(
  hasPortfolioAccount: boolean,
  copy: AiLocalInsightsCopy = EN_AI_LOCAL_INSIGHTS_COPY,
): AiInsightAction {
  if (hasPortfolioAccount) {
    return {
      label: copy.actions.logTrade,
      kind: "link",
      href: "/log?create=1",
    };
  }
  return {
    label: copy.actions.addPortfolioAccount,
    kind: "link",
    href: FAMILY_WEALTH_ACCOUNTS_HREF,
  };
}

/**
 * Rewrite bare “log a trade” insight links to Accounts when no portfolio account exists.
 */
export function gateInsightInvestActions(
  result: AiInsightsResult,
  hasPortfolioAccount: boolean,
  copy: AiLocalInsightsCopy = EN_AI_LOCAL_INSIGHTS_COPY,
): AiInsightsResult {
  if (hasPortfolioAccount) return result;

  return {
    ...result,
    cards: result.cards.map((card) => ({
      ...card,
      actions: card.actions?.map((action) => {
        if (action.kind !== "link" || !action.href) return action;
        if (!isBareLogbookCreateHref(action.href)) return action;
        return {
          ...action,
          href: rewriteInvestCaptureHref(action.href, false),
          label: copy.actions.addPortfolioAccount,
        };
      }),
    })),
  };
}

export function buildLocalBridgeInsights(
  input: LocalBridgeInsightInput,
  copy: AiLocalInsightsCopy = EN_AI_LOCAL_INSIGHTS_COPY,
  familyCopy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): AiInsightsResult {
  const currency = input.currency?.trim() || DEFAULT_PORTFOLIO_BASE;
  const money = (value: number) => formatMoney(value, currency, true);
  const cards: AiInsightCard[] = [];
  const household = input.household;
  const hasPortfolioAccount = input.hasPortfolioAccount ?? false;
  const a = copy.actions;

  if (input.positionCount === 0 && !household?.hasHousehold) {
    return {
      headline: tLocal(copy, "bridge", "emptyHeadline"),
      source: "local",
      cards: [
        {
          id: "bridge-empty",
          tone: "neutral",
          title: tLocal(copy, "bridge", "emptyTitle"),
          summary: hasPortfolioAccount
            ? tLocal(copy, "bridge", "emptySummaryWithPortfolio")
            : tLocal(copy, "bridge", "emptySummaryNoPortfolio"),
          actions: [
            { label: a.familySpending, kind: "link", href: "/budget/spend" },
            investCaptureAction(hasPortfolioAccount, copy),
          ],
        },
      ],
    };
  }

  if (
    household?.hasHousehold &&
    household.cashOnHand != null &&
    input.positionCount > 0
  ) {
    const cashShare = input.cashPct ?? 0;
    const investShare = Math.max(0, 100 - cashShare);
    cards.push({
      id: "family-wealth-balance",
      tone: "highlight",
      title: tLocal(copy, "bridge", "savingsTitle"),
      summary: tLocal(copy, "bridge", "savingsSummary", {
        cashShare: cashShare.toFixed(0),
        cash: money(household.cashOnHand),
        investShare: investShare.toFixed(0),
      }),
      actions: [
        {
          label: a.askGrok,
          kind: "ai_followup",
          prompt: `${familyCopy.savingsVsInvestingPrompt ?? FAMILY_WEALTH_SAVINGS_VS_INVESTING_PROMPT}${tLocal(copy, "bridge", "savingsPromptSuffix")}`,
        },
        { label: a.householdPlan, kind: "link", href: "/budget" },
      ],
    });
  }

  if (household?.hasHousehold && household.envelopeAvailable != null) {
    const tone =
      household.envelopeAvailable < 0
        ? "warning"
        : household.envelopeAvailable > 0
          ? "positive"
          : "neutral";
    cards.push({
      id: "family-household-cash",
      tone,
      title: tLocal(copy, "bridge", "readyTitle"),
      summary:
        household.envelopeAvailable >= 0
          ? tLocal(copy, "bridge", "readyPositive", {
              amount: money(household.envelopeAvailable),
            })
          : tLocal(copy, "bridge", "readyNegative", {
              amount: money(Math.abs(household.envelopeAvailable)),
            }),
      actions: [
        {
          label: a.askGrok,
          kind: "ai_followup",
          prompt: `${familyCopy.householdCashVsInvestmentsPrompt ?? FAMILY_WEALTH_HOUSEHOLD_CASH_VS_INVESTMENTS_PROMPT}${tLocal(copy, "bridge", "readyPromptSuffix")}`,
        },
        { label: a.familySpending, kind: "link", href: "/budget/spend" },
        { label: a.budgetRules, kind: "link", href: "/budget/rules" },
      ],
    });
  }

  if (input.positionCount === 0) {
    return {
      headline: tLocal(copy, "bridge", "householdOnlyHeadline"),
      source: "local",
      cards: cards.slice(0, 4),
    };
  }

  if (input.dayChangePct != null && Number.isFinite(input.dayChangePct)) {
    const dayTone =
      input.dayChangePct > 0.5
        ? "positive"
        : input.dayChangePct < -0.5
          ? "warning"
          : "neutral";
    cards.push({
      id: "bridge-day",
      tone: dayTone,
      title: tLocal(copy, "bridge", "dayTitle"),
      summary: tLocal(
        copy,
        "bridge",
        input.dayChangePct >= 0 ? "dayUp" : "dayDown",
        { pct: Math.abs(input.dayChangePct).toFixed(2) },
      ),
      detail: tLocal(copy, "bridge", "dayDetail", {
        aum: money(input.totalAum),
        btc: input.btcWeightPct.toFixed(1),
      }),
      actions: [
        { label: a.openFleet, kind: "link", href: "/fleet" },
        {
          label: a.askGrokMore,
          kind: "ai_followup",
          prompt: tLocal(copy, "bridge", "dayPrompt"),
        },
      ],
    });
  }

  if (input.momentumAvg != null) {
    const score = Math.round(input.momentumAvg);
    cards.push({
      id: "bridge-momentum",
      tone: score >= 60 ? "positive" : score < 45 ? "warning" : "neutral",
      title: tLocal(copy, "bridge", "momentumTitle"),
      summary: tLocal(copy, "bridge", "momentumSummary", {
        score,
        count: input.positionCount,
      }),
      actions: [
        {
          label: input.showRadarPreview ? a.scanRadar : a.viewPosition,
          kind: "link",
          href: input.showRadarPreview ? "/radar" : "/fleet",
        },
      ],
    });
  }

  return {
    headline: tLocal(copy, "bridge", "headline", {
      aum: money(input.totalAum),
    }),
    source: "local",
    cards,
  };
}

export type LocalFleetInsightInput = {
  positionCount: number;
  topSymbol?: string;
  topWeightPct?: number;
  weakestMomentum?: { symbol: string; score: number };
  strongestMomentum?: { symbol: string; score: number };
  /** Trade-capable fleet account present — gates bare logbook create CTAs. */
  hasPortfolioAccount?: boolean;
  /**
   * When true (ops staff), momentum CTAs deep-link to Radar.
   * Default false — Radar is coming soon for general captains.
   */
  showRadarPreview?: boolean;
};

export function buildLocalFleetInsights(
  input: LocalFleetInsightInput,
  copy: AiLocalInsightsCopy = EN_AI_LOCAL_INSIGHTS_COPY,
): AiInsightsResult {
  const hasPortfolioAccount = input.hasPortfolioAccount ?? false;
  const a = copy.actions;

  if (input.positionCount === 0) {
    return {
      headline: tLocal(copy, "fleet", "emptyHeadline"),
      source: "local",
      cards: [
        {
          id: "fleet-empty",
          tone: "neutral",
          title: tLocal(copy, "fleet", "emptyTitle"),
          summary: hasPortfolioAccount
            ? tLocal(copy, "fleet", "emptySummaryWithPortfolio")
            : tLocal(copy, "fleet", "emptySummaryNoPortfolio"),
          actions: [investCaptureAction(hasPortfolioAccount, copy)],
        },
      ],
    };
  }

  const cards: AiInsightCard[] = [];

  if (input.topSymbol && input.topWeightPct != null) {
    cards.push({
      id: "fleet-concentration",
      tone: input.topWeightPct > 25 ? "warning" : "highlight",
      title: tLocal(copy, "fleet", "largestTitle"),
      summary: tLocal(copy, "fleet", "largestSummary", {
        symbol: input.topSymbol,
        weight: input.topWeightPct.toFixed(1),
      }),
      actions: [
        {
          label: a.viewPosition,
          kind: "link",
          href: `/fleet?highlight=${encodeURIComponent(input.topSymbol)}`,
        },
      ],
    });
  }

  if (input.strongestMomentum) {
    cards.push({
      id: "fleet-strong",
      tone: "positive",
      title: tLocal(copy, "fleet", "strongTitle"),
      summary: tLocal(copy, "fleet", "strongSummary", {
        symbol: input.strongestMomentum.symbol,
        score: Math.round(input.strongestMomentum.score),
      }),
      actions: [
        {
          label: input.showRadarPreview ? a.openRadar : a.viewPosition,
          kind: "link",
          href: input.showRadarPreview
            ? "/radar"
            : `/fleet?highlight=${encodeURIComponent(input.strongestMomentum.symbol)}`,
        },
      ],
    });
  }

  if (input.weakestMomentum) {
    const score = Math.round(input.weakestMomentum.score);
    cards.push({
      id: "fleet-weak",
      tone: "warning",
      title: tLocal(copy, "fleet", "weakTitle"),
      summary: tLocal(copy, "fleet", "weakSummary", {
        symbol: input.weakestMomentum.symbol,
        score,
      }),
      actions: [
        {
          label: a.askGrokMore,
          kind: "ai_followup",
          prompt: tLocal(copy, "fleet", "weakPrompt", {
            symbol: input.weakestMomentum.symbol,
            score,
          }),
        },
      ],
    });
  }

  return {
    headline:
      input.positionCount === 1
        ? tLocal(copy, "fleet", "headlineOne")
        : tLocal(copy, "fleet", "headlineMany", {
            count: input.positionCount,
          }),
    source: "local",
    cards,
  };
}
