"use client";

import { CurrencyBadge } from "@/components/captain/currency-badge";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { formatSignedPct } from "@/lib/captain/core/formatters";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import {
  DEFAULT_PORTFOLIO_BASE,
  normalizeCurrencyCode,
} from "@/lib/captain/fx/fx-shared";
import {
  logbookRealizedPrimaryEur,
  logbookRealizedPrimaryPct,
} from "@/lib/captain/reports/logbook-realized-shared";
import type { LogbookRealizedPnl } from "@/lib/captain/reports/logbook-shared";
import { cn } from "@/lib/utils";

type LogbookRealizedPnlDisplayProps = {
  realized: LogbookRealizedPnl | null | undefined;
  /** When true, show em dash for missing (table). When false, hide entirely. */
  showUnavailable?: boolean;
  unavailableLabel?: string;
  size?: "xs" | "sm" | "md";
  align?: "left" | "right";
  className?: string;
  /** Optional prefix label (form total rows already have a label). */
  showPct?: boolean;
  /**
   * `inline` — EUR + % on one line (dense tables).
   * `stack` — EUR primary, % second line (impact preview / sheets).
   */
  pctLayout?: "inline" | "stack";
  formatLocale?: string;
};

/**
 * Calm realized P&L chip: signed EUR + optional % in gold/crimson.
 * Trade value stays separate — this is profit vs cost basis (FIFO) only.
 */
export function LogbookRealizedPnlDisplay({
  realized,
  showUnavailable = false,
  unavailableLabel = "—",
  size = "sm",
  align = "right",
  className,
  showPct = true,
  pctLayout = "inline",
}: LogbookRealizedPnlDisplayProps) {
  const { signed, formatLocale } = useFormatBaseMoney();
  const primary = logbookRealizedPrimaryEur(realized);
  const pct = showPct ? logbookRealizedPrimaryPct(realized) : null;
  const stack = pctLayout === "stack";

  if (primary == null) {
    if (!showUnavailable) return null;
    return (
      <span
        className={cn(
          "font-mono tabular-nums text-muted-foreground",
          // Money-critical floor ≥ text-sm (14 px) even for dense table sizes
          size === "xs" && "text-sm",
          size === "sm" && "text-sm",
          size === "md" && "text-base",
          align === "right" && "text-right",
          className,
        )}
      >
        {unavailableLabel}
      </span>
    );
  }

  const pctClass = cn(
    "font-medium opacity-80",
    // Stacked % under decision EUR is a meaningful companion (14px).
    stack && size === "md" && "text-sm font-normal",
    // Denser table sizes stay telemetry-scale.
    stack && size === "sm" && "text-xs font-normal",
    stack && size === "xs" && "text-xs font-normal",
  );

  return (
    <span
      className={cn(
        "inline-flex max-w-full font-mono font-semibold tabular-nums tracking-tight",
        stack ? "flex-col gap-0.5" : "flex-row items-baseline gap-1.5",
        size === "xs" && "text-sm",
        size === "sm" && "text-sm",
        size === "md" && "text-base",
        align === "right" && "text-right",
        align === "right" && (stack ? "items-end" : "justify-end"),
        fleetPnlClass(primary),
        className,
      )}
    >
      <span className={stack ? "leading-tight" : undefined}>
        <FormattedAmount text={signed(primary)} />
      </span>
      {pct != null ? (
        <span className={cn(pctClass, stack && "leading-tight")}>
          <FormattedAmount text={formatSignedPct(pct, formatLocale)} />
        </span>
      ) : null}
    </span>
  );
}

type LogbookTradeValueCellProps = {
  amountEur: number;
  realized?: LogbookRealizedPnl | null;
  isExit: boolean;
  /** Bookkeeping plug — quantity mark, not money leaving. */
  quiet?: boolean;
  tradeValueLabel?: string;
  realizedLabel?: string;
  className?: string;
  /** Trade currency — badge when it differs from portfolio base. */
  currency?: string | null;
  baseCurrency?: string | null;
};

/**
 * EUR cell: cash-flow trade amount (spend − / receive +) + realized P&L on exits.
 * Shows a small currency badge when the trade currency ≠ portfolio base.
 */
export function LogbookTradeValueCell({
  amountEur,
  realized,
  isExit,
  quiet = false,
  tradeValueLabel,
  realizedLabel,
  className,
  currency,
  baseCurrency,
}: LogbookTradeValueCellProps) {
  const { signed, formatLocale } = useFormatBaseMoney();
  const primary = logbookRealizedPrimaryEur(realized);
  const tradeCcy = currency ? normalizeCurrencyCode(currency) : null;
  const baseCcy = normalizeCurrencyCode(
    baseCurrency?.trim() || DEFAULT_PORTFOLIO_BASE,
  );
  const showCurrencyBadge = Boolean(
    tradeCcy && tradeCcy !== baseCcy && tradeCcy.length === 3,
  );

  return (
    <div
      className={cn("flex flex-col items-end gap-0.5 tabular-nums", className)}
    >
      <span
        className={cn(
          "inline-flex items-center gap-1 font-mono text-sm font-medium",
          quiet
            ? "text-muted-foreground"
            : amountEur < 0
              ? "text-[var(--captain-crimson)]"
              : amountEur > 0
                ? "text-[var(--captain-gold)]"
                : "text-muted-foreground",
        )}
        title={tradeValueLabel}
      >
        <FormattedAmount text={signed(amountEur)} />
        {showCurrencyBadge && tradeCcy ? (
          <CurrencyBadge currency={tradeCcy} className="scale-90" />
        ) : null}
      </span>
      {isExit ? (
        primary != null ? (
          <span title={realizedLabel}>
            <LogbookRealizedPnlDisplay
              realized={realized}
              size="xs"
              formatLocale={formatLocale}
              className="opacity-95"
            />
          </span>
        ) : (
          <span
            className="font-mono text-sm tabular-nums text-muted-foreground/70"
            title={realizedLabel}
          >
            —
          </span>
        )
      ) : null}
    </div>
  );
}
