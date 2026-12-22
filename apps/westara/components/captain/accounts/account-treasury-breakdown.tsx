"use client";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatMoney,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { cn } from "@/lib/utils";

export type AccountTreasurySleeve = "equities" | "cash" | "btc" | "xbt";

export type TreasuryBreakdownRow = {
  label: string;
  value: number;
  pct: number;
  sleeve?: AccountTreasurySleeve;
  meterVariant?: "btc" | "xbt";
};

type AccountTreasuryBreakdownProps = {
  rows: TreasuryBreakdownRow[];
  className?: string;
  /** Portfolio reporting currency for the value labels. */
  currency?: string;
};

export function AccountTreasuryBreakdown({
  rows,
  className,
  currency = DEFAULT_PORTFOLIO_BASE,
}: AccountTreasuryBreakdownProps) {
  const copy = useAccountsCopy();
  const formatLocale = useFormatLocale();
  const visible = rows.filter((row) => row.value > 0);
  if (visible.length === 0) return null;

  return (
    <div className={cn("accounts-treasury-breakdown", className)}>
      {visible.map((row) => (
        <div key={row.label} className="accounts-treasury-row">
          <div className="flex items-baseline justify-between gap-3">
            <span className="captain-type-label text-muted-foreground">
              {row.label}
            </span>
            <span className="font-mono text-base font-semibold tabular-nums text-foreground sm:text-sm">
              <FormattedAmount
                text={formatMoney(row.value, currency, true, formatLocale)}
              />
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <meter
              className={cn(
                "captain-kpi-meter min-w-0 flex-1",
                row.meterVariant === "btc" && "captain-kpi-meter--btc",
                row.meterVariant === "xbt" && "captain-kpi-meter--xbt",
              )}
              min={0}
              max={100}
              value={Math.min(100, Math.max(0, row.pct))}
              aria-label={copy.treasuryMeterAria(row.label, row.pct)}
            />
            <span className="min-w-11 shrink-0 text-right font-mono text-sm tabular-nums text-muted-foreground">
              <FormattedAmount
                text={formatPercentPoints(row.pct, formatLocale)}
              />
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
