"use client";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";

import { pnlBarFillPct } from "@/lib/captain/core/pnl-bar-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

export type PnlBarCellProps = {
  value: number | null | undefined;
  maxAbs: number;
  /** When false, renders signed EUR only (no bar). */
  enabled?: boolean;
  variant?: "compact" | "detailed";
  label?: string;
  className?: string;
};

export function PnlBarCell({
  value,
  maxAbs,
  enabled = true,
  variant = "compact",
  label = "Profit and loss",
  className,
}: PnlBarCellProps) {
  const { signed } = useFormatBaseMoney();
  const numeric = value != null && Number.isFinite(value) ? value : null;
  const formatted = signed(numeric);
  const toneClass = fleetPnlClass(numeric);

  if (!enabled) {
    return (
      <span
        className={cn(
          "font-mono text-sm font-medium tabular-nums",
          toneClass,
          className,
        )}
      >
        <FormattedAmount text={formatted} />
      </span>
    );
  }

  const fillHalfPct = pnlBarFillPct(numeric, maxAbs) / 2;
  const isNegative = numeric != null && numeric < 0;
  const isPositive = numeric != null && numeric > 0;

  return (
    <div
      className={cn("inline-flex max-w-full items-center gap-1.5", className)}
    >
      <span className="sr-only">
        {label}: {formatted}
      </span>
      <div
        className={cn(
          "pnl-bar-track shrink-0",
          variant === "compact" ? "w-14" : "w-20",
          variant === "detailed" && "pnl-bar-track--detailed",
        )}
        aria-hidden
      >
        <div className="pnl-bar-zero" />
        {isPositive ? (
          <div
            className="pnl-bar-fill pnl-bar-fill--positive"
            style={{ width: `${fillHalfPct}%` }}
          />
        ) : null}
        {isNegative ? (
          <div
            className="pnl-bar-fill pnl-bar-fill--negative"
            style={{ width: `${fillHalfPct}%` }}
          />
        ) : null}
      </div>
      <span
        className={cn(
          "shrink-0 text-right font-mono text-sm font-medium tabular-nums",
          toneClass,
        )}
      >
        <FormattedAmount text={formatted} announce={false} />
      </span>
    </div>
  );
}
