import {
  formatAccountSelectionLabel,
  formatYearRangeLabel,
} from "@/lib/captain/core/multi-filter-shared";

export type CommonFilterTranslator = (
  key: "allYears" | "allAccounts" | "yearsCount" | "accountsCount",
  values?: { count?: number },
) => string;

export function localizedYearRangeLabel(
  years: readonly number[],
  t: CommonFilterTranslator,
): string {
  return formatYearRangeLabel(years, {
    allLabel: t("allYears"),
    yearsCountLabel: (count) => t("yearsCount", { count }),
  });
}

export function localizedAccountSelectionLabel(
  names: readonly string[],
  t: CommonFilterTranslator,
  options?: { allLabel?: string; maxNames?: number },
): string {
  return formatAccountSelectionLabel(names, {
    allLabel: options?.allLabel ?? t("allAccounts"),
    accountsCountLabel: (count) => t("accountsCount", { count }),
    maxNames: options?.maxNames,
  });
}
