"use client";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { TreasuryBreakdown } from "@/lib/captain/bridge/treasury-shared";
import { formatPercentPoints } from "@/lib/captain/core/formatters";
import { fleetBitcoinSleeveTitle } from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

type BridgeTreasurySectionProps = {
  treasury: TreasuryBreakdown;
  preciseMoney?: boolean;
};

type SleeveId = "equities" | "cash" | "btc" | "xbt";

type Sleeve = {
  id: SleeveId;
  label: string;
  value: number;
  pct: number;
};

/**
 * One weight bar + sleeve figures.
 * Phone: ledger rows (name | amount | %). md+: three start-aligned columns under the bar.
 * Reuses existing treasury totals — no new series math.
 */
export function BridgeTreasurySection({
  treasury,
  preciseMoney = true,
}: BridgeTreasurySectionProps) {
  const copy = useBridgeCopy();
  const { money, formatLocale } = useFormatBaseMoney();
  const sleeves: Sleeve[] = [
    {
      id: "equities",
      label: copy.kpi.equities,
      value: treasury.equitiesValue,
      pct: treasury.equitiesPct,
    },
    {
      id: "cash",
      label: copy.kpi.cash,
      value: treasury.cashValue,
      pct: treasury.cashPct,
    },
    {
      id: "btc",
      label: fleetBitcoinSleeveTitle({
        hasBtc: treasury.btcValue > 0,
        hasXbt: treasury.xbtValue > 0,
        btc: copy.kpi.btc,
        xbt: copy.kpi.xbt,
        both: copy.kpi.bitcoin,
      }),
      value: treasury.btcValue + treasury.xbtValue,
      pct: treasury.btcPct + treasury.xbtPct,
    },
  ];
  const barTotal = sleeves.reduce(
    (sum, sleeve) => sum + Math.max(0, sleeve.pct),
    0,
  );
  const aria = sleeves
    .map(
      (sleeve) =>
        `${sleeve.label} ${money(sleeve.value, preciseMoney)} ${formatPercentPoints(sleeve.pct, formatLocale)}`,
    )
    .join(" · ");

  return (
    <div className="bridge-wealth-sleeves">
      {barTotal > 0 ? (
        <div
          className="bridge-wealth-sleeves__bar"
          role="img"
          aria-label={aria}
        >
          {sleeves.map((sleeve) => {
            const width = (Math.max(0, sleeve.pct) / barTotal) * 100;
            if (width <= 0) return null;
            return (
              <span
                key={sleeve.id}
                className={cn(
                  "bridge-wealth-sleeves__seg",
                  `bridge-wealth-sleeves__seg--${sleeve.id}`,
                )}
                style={{ flex: `0 0 ${width}%`, width: `${width}%` }}
              />
            );
          })}
        </div>
      ) : null}
      <ul className="bridge-wealth-sleeves__list">
        {sleeves.map((sleeve) => (
          <li
            key={sleeve.id}
            className={cn(
              "bridge-wealth-sleeves__item",
              `bridge-wealth-sleeves__item--${sleeve.id}`,
            )}
          >
            <span className="bridge-wealth-sleeves__name">
              <span
                className={cn(
                  "bridge-wealth-sleeves__swatch",
                  `bridge-wealth-sleeves__swatch--${sleeve.id}`,
                )}
                aria-hidden
              />
              <span className="bridge-wealth-sleeves__label">
                {sleeve.label}
              </span>
            </span>
            <span className="bridge-wealth-sleeves__figures">
              <span className="bridge-wealth-sleeves__amount font-mono font-semibold tabular-nums">
                <FormattedAmount
                  text={money(sleeve.value, preciseMoney)}
                  zero="figure"
                  announce={false}
                />
              </span>
              <span className="bridge-wealth-sleeves__pct captain-type-meta font-mono text-muted-foreground">
                <FormattedAmount
                  text={formatPercentPoints(sleeve.pct, formatLocale)}
                  announce={false}
                />
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
