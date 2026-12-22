/** Client-safe year-plan drift chip — muted variance when meaningful. */

import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

/** Minimum planned expense before drift is meaningful. */
export const FORECAST_DRIFT_MIN_EXPENSE_PLANNED_EUR = 100;

/** Minimum absolute net variance to surface the chip. */
export const FORECAST_DRIFT_MIN_NET_VARIANCE_EUR = 50;

/** Minimum relative net variance (share of planned expense). */
export const FORECAST_DRIFT_MIN_NET_VARIANCE_RATIO = 0.05;

export type BudgetForecastDriftSnapshot = {
  line: string;
  netVariance: number;
  expensePlanned: number;
  periodLabel?: string | null;
};

export function buildBudgetForecastDriftLine(input: {
  netVariance: number;
  expensePlanned: number;
  copy?: FamilyWealthCopy;
  formatLocale?: string;
  currency?: string;
}): string | null {
  const {
    netVariance,
    expensePlanned,
    copy = EN_FAMILY_WEALTH_COPY_EXPORT,
    formatLocale = DEFAULT_FORMAT_LOCALE,
    currency = DEFAULT_PORTFOLIO_BASE,
  } = input;

  if (expensePlanned < FORECAST_DRIFT_MIN_EXPENSE_PLANNED_EUR) return null;

  const absVariance = Math.abs(netVariance);
  if (
    absVariance < FORECAST_DRIFT_MIN_NET_VARIANCE_EUR &&
    absVariance / expensePlanned < FORECAST_DRIFT_MIN_NET_VARIANCE_RATIO
  ) {
    return null;
  }

  if (netVariance > 0) {
    return formatFamilyWealthMessage(copy.forecastDriftAhead, {
      amount: formatMoney(netVariance, currency, false, formatLocale),
    });
  }
  if (netVariance < 0) {
    return formatFamilyWealthMessage(copy.forecastDriftBehind, {
      amount: formatMoney(Math.abs(netVariance), currency, false, formatLocale),
    });
  }
  return null;
}
