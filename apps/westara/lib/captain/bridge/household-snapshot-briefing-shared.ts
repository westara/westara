/** Client-safe Übersicht PDF briefing — period, ranking, page-2 layout. */

import {
  buildSnapshotKpiStrip,
  formatSnapshotAsOf,
  formatSnapshotCashOnHandLabel,
  formatSnapshotEur,
  formatSnapshotPct,
  formatSnapshotPctUnsigned,
  type HouseholdSnapshotActivityRow,
  type HouseholdSnapshotCashflowYtd,
  type HouseholdSnapshotExportInput,
  type HouseholdSnapshotHolding,
  type HouseholdSnapshotPdfLabels,
  type HouseholdSnapshotSpendCategory,
  hasNonZeroMoney,
  hasPositiveMoney,
  pdfSafeText,
  type SnapshotLayout,
} from "@/lib/captain/bridge/household-snapshot-export-shared";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import type { CaptainLocale } from "@/lib/i18n/config";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

/** Long month + year for print period (not the 3-letter chip label). */
export function formatSnapshotPeriodLabel(
  year: number,
  month: number,
  locale: CaptainLocale,
): string {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return Number.isFinite(year) ? String(year) : "";
  }
  const monthName = new Intl.DateTimeFormat(formatLocaleForUiLocale(locale), {
    month: "long",
  }).format(new Date(2024, month - 1, 1));
  return `${monthName} ${year}`;
}

export function formatSnapshotOfPlan(
  actual: number | null | undefined,
  planned: number | null | undefined,
  locale: CaptainLocale,
  labels: Pick<HouseholdSnapshotPdfLabels, "ofPlanTemplate">,
): string | null {
  if (
    actual == null ||
    planned == null ||
    !Number.isFinite(actual) ||
    !Number.isFinite(planned) ||
    planned <= 0
  ) {
    return null;
  }
  const pct = (actual / planned) * 100;
  return formatFamilyWealthMessage(labels.ofPlanTemplate, {
    pct: formatSnapshotPctUnsigned(pct, locale),
  });
}

export function formatSnapshotMomChip(
  input: Pick<
    HouseholdSnapshotExportInput,
    "monthOverMonthAmount" | "monthOverMonthChip" | "locale" | "baseCurrency"
  >,
  labels: Pick<HouseholdSnapshotPdfLabels, "momBetterTemplate">,
): string | null {
  if (
    input.monthOverMonthAmount != null &&
    Number.isFinite(input.monthOverMonthAmount) &&
    input.monthOverMonthAmount !== 0
  ) {
    return formatFamilyWealthMessage(labels.momBetterTemplate, {
      amount: formatSnapshotEur(
        input.monthOverMonthAmount,
        input.locale,
        false,
        input.baseCurrency,
      ),
    });
  }
  const chip = input.monthOverMonthChip?.trim();
  return chip ? pdfSafeText(chip) : null;
}

export const SNAPSHOT_PDF_MAX_HOLDINGS = 8;
export const SNAPSHOT_PDF_MAX_ACTIVITY = 5;
export const SNAPSHOT_PDF_MAX_SPEND_CATEGORIES = 5;

export function rankHoldingsForSnapshotPdf(
  rows: HouseholdSnapshotHolding[] | undefined,
  max = SNAPSHOT_PDF_MAX_HOLDINGS,
): HouseholdSnapshotHolding[] {
  if (!rows || rows.length === 0) return [];
  return [...rows]
    .filter((row) => Number.isFinite(row.value) && row.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, max);
}

export function rankActivityForSnapshotPdf(
  rows: HouseholdSnapshotActivityRow[] | undefined,
  max = SNAPSHOT_PDF_MAX_ACTIVITY,
): HouseholdSnapshotActivityRow[] {
  if (!rows || rows.length === 0) return [];
  return rows
    .filter((row) => row.title.trim() && Number.isFinite(row.amount))
    .slice(0, max);
}

export function rankSpendCategoriesForSnapshotPdf(
  rows: HouseholdSnapshotSpendCategory[] | undefined,
  max = SNAPSHOT_PDF_MAX_SPEND_CATEGORIES,
): HouseholdSnapshotSpendCategory[] {
  if (!rows || rows.length === 0) return [];
  return [...rows]
    .filter((row) => row.category.trim() && hasPositiveMoney(row.actual))
    .sort((a, b) => b.actual - a.actual)
    .slice(0, max);
}

export function hasSnapshotYtdSignal(
  ytd: HouseholdSnapshotCashflowYtd | null | undefined,
): ytd is HouseholdSnapshotCashflowYtd {
  if (!ytd) return false;
  return (
    hasNonZeroMoney(ytd.incomeActual) ||
    hasNonZeroMoney(ytd.expenseActual) ||
    hasNonZeroMoney(ytd.netActual)
  );
}

/**
 * Two-page briefing when both domains have signal, or when holdings /
 * activity / YTD would overflow a partner one-pager.
 */
export function shouldSnapshotUseDetailPage(
  input: HouseholdSnapshotExportInput,
  layout: SnapshotLayout,
): boolean {
  const holdings = rankHoldingsForSnapshotPdf(input.allocationHoldings);
  const activity = rankActivityForSnapshotPdf(input.recentActivity);
  const topSpend = rankSpendCategoriesForSnapshotPdf(input.topSpendCategories);
  if (layout.showWealth && layout.showHouseholdMonth) return true;
  if (holdings.length >= 4) return true;
  if (activity.length >= 3) return true;
  if (topSpend.length >= 3) return true;
  if (hasSnapshotYtdSignal(input.cashflowYtd) && layout.showHouseholdMonth) {
    return true;
  }
  return false;
}

export type SnapshotBriefingKpiItem = {
  label: string;
  value: string;
  hint: string | null;
  signed?: number | null;
};

/**
 * Executive KPI strip for page 1. Wealth briefings always show this
 * (even when body columns exist). Household-only keeps the thin strip.
 */
export function buildBriefingKpiStrip(
  input: HouseholdSnapshotExportInput,
  layout: SnapshotLayout,
  labels: HouseholdSnapshotPdfLabels,
): SnapshotBriefingKpiItem[] {
  const locale = input.locale;
  const items: SnapshotBriefingKpiItem[] = [];
  const max = 4;

  const push = (item: SnapshotBriefingKpiItem) => {
    if (items.length >= max) return;
    items.push(item);
  };

  if (layout.showWealth) {
    if (input.openPnl != null && Number.isFinite(input.openPnl)) {
      push({
        label: labels.unrealized,
        value: formatSnapshotEur(
          input.openPnl,
          locale,
          false,
          input.baseCurrency,
        ),
        hint:
          input.openPnlPct != null
            ? formatSnapshotPct(input.openPnlPct, locale)
            : null,
        signed: input.openPnl,
      });
    }
    if (input.realizedYtdPnl != null && Number.isFinite(input.realizedYtdPnl)) {
      push({
        label: labels.realizedYtd,
        value: formatSnapshotEur(
          input.realizedYtdPnl,
          locale,
          false,
          input.baseCurrency,
        ),
        hint:
          input.realizedYtdPct != null
            ? formatSnapshotPct(input.realizedYtdPct, locale)
            : null,
        signed: input.realizedYtdPnl,
      });
    }
    if (hasPositiveMoney(input.cashOnHand)) {
      push({
        label: formatSnapshotCashOnHandLabel(input.cashCurrencies, labels),
        value: formatSnapshotEur(
          input.cashOnHand,
          locale,
          false,
          input.baseCurrency,
        ),
        hint: formatSnapshotAsOf(input.cashAsOfDate, locale, labels),
      });
    }
    if (
      input.positionCount != null &&
      Number.isFinite(input.positionCount) &&
      input.positionCount > 0
    ) {
      push({
        label: labels.positions,
        value: String(Math.round(input.positionCount)),
        hint: null,
      });
    }
    return items.slice(0, max);
  }

  return buildSnapshotKpiStrip(input, layout, labels, { dualColumns: false });
}
