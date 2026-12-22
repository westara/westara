"use client";

import type { CSSProperties } from "react";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  buildMonthWealthMixRows,
  type MonthWealthFooterLine,
} from "@/lib/captain/bridge/bridge-month-wealth-shared";
import { cn } from "@/lib/utils";

type BridgeMonthWealthWaterfallProps = {
  lines: MonthWealthFooterLine[];
  labels: string[];
  amounts: string[];
  ariaLabel: string;
};

/**
 * Month mix as horizontal rows (label · proportional bar · amount).
 * Equal-column waterfall starved when one driver dominates.
 */
export function BridgeMonthWealthWaterfall({
  lines,
  labels,
  amounts,
  ariaLabel,
}: BridgeMonthWealthWaterfallProps) {
  const rows = buildMonthWealthMixRows(lines);
  if (!rows) return null;

  return (
    <ul className="bridge-month-wealth-mix" aria-label={ariaLabel}>
      {rows.map((row, index) => (
        <li key={row.id} className="bridge-month-wealth-mix__row">
          <span className="bridge-month-wealth-mix__label captain-type-label text-muted-foreground">
            {labels[index] ?? row.id}
          </span>
          <span className="bridge-month-wealth-mix__track" aria-hidden>
            <span
              className={cn(
                "bridge-month-wealth-mix__bar",
                row.tone === "gold" && "bridge-month-wealth-mix__bar--gold",
                row.tone === "crimson" &&
                  "bridge-month-wealth-mix__bar--crimson",
                row.tone === "muted" && "bridge-month-wealth-mix__bar--muted",
                row.amount > 0 && "bridge-month-wealth-mix__bar--pos",
                row.amount < 0 && "bridge-month-wealth-mix__bar--neg",
              )}
              style={
                {
                  "--mix-width": `${row.widthPct}%`,
                } as CSSProperties
              }
            />
          </span>
          <span
            className={cn(
              "bridge-month-wealth-mix__amount font-mono font-semibold tabular-nums",
              row.tone === "gold" && "captain-text-gold",
              row.tone === "crimson" && "captain-text-crimson",
              row.tone === "muted" && "text-muted-foreground",
            )}
          >
            {amounts[index] ? (
              <FormattedAmount
                text={amounts[index] ?? ""}
                zero="figure"
                announce={false}
              />
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
