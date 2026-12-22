/**
 * Neutral Ask-composer prefills from an Explain KPI context.
 * Composer text for Explain → Ask (send vs draft decided by the opener).
 */

import {
  buildExplainMyNumbersPrompt,
  type ExplainMyNumbersContext,
} from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMonthYear,
  formatPctPoints,
  formatSignedMoney,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

function pctWithSign(value: number, formatLocale: string): string {
  const digits = Number.isInteger(value) ? 0 : 1;
  return `${formatPctPoints(value, formatLocale, digits)} %`;
}

function monthsWithUnit(
  months: number,
  unit: string,
  formatLocale: string,
): string {
  const digits = Number.isInteger(months) ? 0 : 1;
  return `${formatPctPoints(months, formatLocale, digits)} ${unit}`;
}

/** Short, neutral question naming the KPI and its current value for Ask. */
export function buildExplainAskPrefill(
  context: ExplainMyNumbersContext,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  switch (context.topic) {
    case "savings-rate":
      return formatFamilyWealthMessage(copy.explainAskPrefillSavingsRate, {
        rate: pctWithSign(context.rate, formatLocale),
        days: context.windowDays,
      });
    case "cash-runway": {
      if (
        context.runwayMonths == null ||
        !Number.isFinite(context.runwayMonths)
      ) {
        return copy.explainAskPrefillCashRunwayEmpty;
      }
      return formatFamilyWealthMessage(copy.explainAskPrefillCashRunway, {
        months: monthsWithUnit(
          context.runwayMonths,
          copy.explainAskPrefillRunwayUnit,
          formatLocale,
        ),
      });
    }
    case "category-gravity":
      return formatFamilyWealthMessage(copy.explainAskPrefillCategoryGravity, {
        pct: pctWithSign(context.weightPct, formatLocale),
        category: context.categoryLabel?.trim() || context.category,
      });
    case "month-wealth-change": {
      const period = formatMonthYear(context.year, context.month, formatLocale);
      return formatFamilyWealthMessage(copy.explainAskPrefillMonthWealth, {
        delta: formatSignedMoney(context.monthDelta, currency, formatLocale),
        period,
      });
    }
    default: {
      const instructions = copy.explainMyNumbersInstructions;
      const prompt = buildExplainMyNumbersPrompt(
        context,
        copy,
        formatLocale,
        currency,
      );
      if (prompt.endsWith(instructions)) {
        return prompt.slice(0, -instructions.length).trim();
      }
      const idx = prompt.indexOf(instructions);
      return idx >= 0
        ? prompt.slice(0, idx).trim()
        : copy.explainAskPrefillGeneric;
    }
  }
}
