import "server-only";

import {
  type Art9XaiOutboundContext,
  art9MatcherHitsCategory,
  createArt9XaiOutboundMaskState,
  maskCategoryForXaiOutbound,
} from "@/lib/captain/ai/art9-xai-outbound-shared";
import type { AskArt9ModelMaskState } from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { formatBudgetExpenseActual } from "@/lib/captain/budget/budget-format-shared";
import type { BudgetCategoryBreakdown } from "@/lib/captain/budget/budget-shared";
import {
  type BudgetEntryRow,
  buildCategoryBreakdown,
  buildMonthlyTrend,
  filterBudgetByYear,
  filterBudgetByYearMonth,
  periodLabel,
  summarizeMonthTotals,
  yearPeriodLabel,
} from "@/lib/captain/budget/budget-shared";
import { formatMoney } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export function sortCategoriesByPlanVariance(
  categories: BudgetCategoryBreakdown[],
  limit: number,
): BudgetCategoryBreakdown[] {
  return [...categories]
    .sort(
      (a, b) => Math.abs(b.actual - b.planned) - Math.abs(a.actual - a.planned),
    )
    .slice(0, limit);
}

export function formatBudgetCategoryLine(
  c: BudgetCategoryBreakdown,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  const money = (value: number) => formatMoney(value, currency, true);
  const variance = c.actual - c.planned;
  return `- ${c.category}: planned ${money(c.planned)}, actual ${money(c.actual)}, variance ${money(variance)}${c.spentPct != null ? `, ${Math.round(c.spentPct)}% of plan` : ""}`;
}

type BudgetMonthContextOptions = {
  categoryLimit?: number;
  trendMonths?: number;
  heading?: string;
  currency?: string;
  xaiArt9?: Art9XaiOutboundContext;
  art9MaskState?: AskArt9ModelMaskState;
};

function categoriesForXaiOutbound(
  categories: BudgetCategoryBreakdown[],
  options: BudgetMonthContextOptions,
  maskState: AskArt9ModelMaskState | null,
): BudgetCategoryBreakdown[] {
  const ctx = options.xaiArt9;
  if (!ctx) return categories;
  const filtered =
    ctx.mode === "automatic"
      ? categories.filter((c) => !art9MatcherHitsCategory(c.category))
      : categories;
  if (!maskState) return filtered;
  return filtered.map((c) => ({
    ...c,
    category: maskCategoryForXaiOutbound(c.category, ctx, maskState),
  }));
}

export function buildBudgetMonthContextBlock(
  rows: BudgetEntryRow[],
  year: number,
  month: number,
  options: BudgetMonthContextOptions = {},
): string {
  const categoryLimit = options.categoryLimit ?? 8;
  const trendMonths = options.trendMonths ?? 4;
  const entries = filterBudgetByYearMonth(rows, year, month);
  const totals = summarizeMonthTotals(entries);
  const categories = sortCategoriesByPlanVariance(
    buildCategoryBreakdown(entries),
    categoryLimit,
  );
  const art9MaskState =
    options.art9MaskState ??
    (options.xaiArt9 ? createArt9XaiOutboundMaskState() : null);
  const categoriesForPrompt = categoriesForXaiOutbound(
    categories,
    options,
    art9MaskState,
  );
  const trend = buildMonthlyTrend(rows, year);
  const period = periodLabel(year, month);
  const currency = options.currency?.trim() || DEFAULT_PORTFOLIO_BASE;
  const money = (value: number) => formatMoney(value, currency, true);
  const heading =
    options.heading ?? `HOUSEHOLD BUDGET — ${period} (${currency})`;

  const categoryLines = categoriesForPrompt.map((c) =>
    formatBudgetCategoryLine(c, currency),
  );
  const trendLines = trend.slice(-trendMonths).map((t) => {
    const spending = `spending planned ${formatBudgetExpenseActual(t.planned, true, undefined, currency)}, spending actual ${formatBudgetExpenseActual(t.actual, true, undefined, currency)}`;
    const income =
      t.incomePlanned > 0 || t.incomeActual > 0
        ? `, income planned ${money(t.incomePlanned)}, income actual ${money(t.incomeActual)}`
        : "";
    return `- ${t.label}: ${spending}${income}`;
  });

  return [
    `${heading}:`,
    `- Categories logged: ${entries.length}`,
    `- Planned: ${money(totals.planned)}`,
    `- Actual: ${money(totals.actual)}`,
    `- Variance: ${money(totals.variance)} (actual − planned)`,
    totals.spentPct != null
      ? `- Spend rate: ${Math.round(totals.spentPct)}% of plan`
      : "- Spend rate: —",
    "",
    "TOP VARIANCE CATEGORIES:",
    categoryLines.length ? categoryLines.join("\n") : "- (none)",
    "",
    `RECENT MONTHLY TREND (last ${trendMonths}):`,
    trendLines.length ? trendLines.join("\n") : "- (none)",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Year-scoped budget context for Actuals “All months” AI insights. */
export function buildBudgetYearContextBlock(
  rows: BudgetEntryRow[],
  year: number,
  options: BudgetMonthContextOptions = {},
): string {
  const categoryLimit = options.categoryLimit ?? 10;
  const trendMonths = options.trendMonths ?? 12;
  const entries = filterBudgetByYear(rows, year);
  const totals = summarizeMonthTotals(entries);
  const categories = sortCategoriesByPlanVariance(
    buildCategoryBreakdown(entries),
    categoryLimit,
  );
  const art9MaskState =
    options.art9MaskState ??
    (options.xaiArt9 ? createArt9XaiOutboundMaskState() : null);
  const categoriesForPrompt = categoriesForXaiOutbound(
    categories,
    options,
    art9MaskState,
  );
  const trend = buildMonthlyTrend(rows, year);
  const period = yearPeriodLabel(year);
  const currency = options.currency?.trim() || DEFAULT_PORTFOLIO_BASE;
  const money = (value: number) => formatMoney(value, currency, true);
  const heading =
    options.heading ?? `HOUSEHOLD BUDGET — ${period} full year (${currency})`;

  const categoryLines = categoriesForPrompt.map((c) =>
    formatBudgetCategoryLine(c, currency),
  );
  const trendLines = trend.slice(-trendMonths).map((t) => {
    const spending = `spending planned ${formatBudgetExpenseActual(t.planned, true, undefined, currency)}, spending actual ${formatBudgetExpenseActual(t.actual, true, undefined, currency)}`;
    const income =
      t.incomePlanned > 0 || t.incomeActual > 0
        ? `, income planned ${money(t.incomePlanned)}, income actual ${money(t.incomeActual)}`
        : "";
    return `- ${t.label}: ${spending}${income}`;
  });

  return [
    `${heading}:`,
    `- Scope: all months of ${year}`,
    `- Category lines logged: ${entries.length}`,
    `- Planned (year sum): ${money(totals.planned)}`,
    `- Actual (year sum): ${money(totals.actual)}`,
    `- Variance: ${money(totals.variance)} (actual − planned)`,
    totals.spentPct != null
      ? `- Spend rate: ${Math.round(totals.spentPct)}% of plan`
      : "- Spend rate: —",
    "",
    "TOP VARIANCE CATEGORIES (year):",
    categoryLines.length ? categoryLines.join("\n") : "- (none)",
    "",
    `MONTHLY TREND (${year}):`,
    trendLines.length ? trendLines.join("\n") : "- (none)",
  ]
    .filter(Boolean)
    .join("\n");
}
