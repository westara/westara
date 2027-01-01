"use client";

import { useTranslations } from "next-intl";

import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { ContractPriceChange } from "@/lib/captain/contracts/contracts-price-change-shared";
import type { ContractRhythmFlag } from "@/lib/captain/contracts/contracts-rhythm-shared";
import {
  formatDateDayShortMonth,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

export type ContractPillText = { label: string; quiet: boolean };

/**
 * One pill per row, the most telling first: a new price explains a missing
 * debit, and a wrong rhythm makes the due day wrong.
 */
export function useContractPillText(): (input: {
  currency: string;
  change?: ContractPriceChange;
  rhythm?: ContractRhythmFlag | null;
}) => ContractPillText | undefined {
  const t = useTranslations("pages.budgetContracts");
  const formatLocale = useFormatLocale();
  return ({ currency, change, rhythm }) => {
    if (change) {
      const direction = t(
        change.direction === "higher"
          ? "priceIncreaseBadge"
          : "priceDecreaseBadge",
      );
      const amount = formatMoney(change.to, currency, true, formatLocale);
      return { label: `${direction} · ${amount}`, quiet: false };
    }
    if (rhythm?.kind === "cadence") {
      return { label: t(`looksCadence.${rhythm.cadence}`), quiet: false };
    }
    if (rhythm?.kind === "missing") {
      const date = formatDateDayShortMonth(rhythm.lastIso, formatLocale);
      return { label: t("noDebitSince", { date }), quiet: true };
    }
    return undefined;
  };
}

export function ContractPill({ pill }: { pill: ContractPillText }) {
  return (
    <span
      className={cn(
        "ml-1.5 inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-muted px-1.5 py-0.5 captain-type-meta",
        pill.quiet ? "text-muted-foreground" : "text-[var(--gold-text)]",
      )}
    >
      <FormattedNumericText text={pill.label} />
    </span>
  );
}
