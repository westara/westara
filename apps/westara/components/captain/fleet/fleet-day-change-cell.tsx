"use client";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { estimateSleeveRowDayChange } from "@/lib/captain/fleet/fleet-day-change-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import { cn } from "@/lib/utils";

type FleetDayChangeCellProps = {
  changePct: number | null;
  marketValue: number | null;
  baseCurrency: string;
  /** % only — tight mobile columns (no € whisper). */
  compact?: boolean;
  className?: string;
};

export function FleetDayChangeCell({
  changePct,
  marketValue,
  baseCurrency,
  compact = false,
  className,
}: FleetDayChangeCellProps) {
  const formatLocale = useFormatLocale();
  if (changePct == null) {
    return (
      <span
        className={cn(
          "text-sm text-muted-foreground",
          compact && "block leading-none",
          className,
        )}
      >
        —
      </span>
    );
  }

  if (compact) {
    return (
      <span
        className={cn(
          "block min-w-0 max-w-full truncate font-mono text-sm font-medium leading-none tabular-nums",
          fleetPnlClass(changePct),
          className,
        )}
      >
        <FormattedAmount text={formatSignedPct(changePct, formatLocale)} />
      </span>
    );
  }

  const amount = estimateSleeveRowDayChange({
    marketValue,
    dayChangePct: changePct,
  });
  const currency = normalizeFleetCurrency(baseCurrency);

  return (
    <span
      className={cn(
        "inline-flex min-w-0 flex-col items-start gap-0.5",
        className,
      )}
    >
      <span
        className={cn(
          "inline-flex max-w-full items-center gap-1 whitespace-nowrap font-mono text-sm font-medium tabular-nums",
          fleetPnlClass(changePct),
        )}
      >
        <FormattedAmount text={formatSignedPct(changePct, formatLocale)} />
      </span>
      {amount != null ? (
        <span
          className={cn(
            "captain-type-meta whitespace-nowrap font-mono tabular-nums",
            fleetPnlClass(amount),
          )}
        >
          <FormattedAmount
            text={formatSignedMoney(amount, currency, formatLocale)}
          />
        </span>
      ) : null}
    </span>
  );
}
