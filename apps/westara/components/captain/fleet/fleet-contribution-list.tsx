"use client";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatSignedMoney } from "@/lib/captain/core/formatters";
import {
  fleetContributionBars,
  fleetContributionDisplay,
  fleetContributionRankMoves,
  fleetHeroFigures,
  statementSleeveContributionSources,
} from "@/lib/captain/fleet/fleet-hero-shared";
import type { PartitionedFleetRows } from "@/lib/captain/fleet/fleet-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import type { StatementSleeveView } from "@/lib/captain/statements/statement-shared";
import { cn } from "@/lib/utils";

type FleetContributionListProps = {
  partitioned: PartitionedFleetRows;
  reportSleeves?: readonly StatementSleeveView[];
  baseCurrency: string;
};

/** Beitrag je Position, unfolded under the Unrealisiert sleeve. */
export function FleetContributionList({
  partitioned,
  reportSleeves = [],
  baseCurrency,
}: FleetContributionListProps) {
  const fleetCopy = useFleetCopy();
  const formatLocale = useFormatLocale();
  const hero = fleetCopy.hero;
  const portfolioBase = normalizeFleetCurrency(baseCurrency);
  const figures = fleetHeroFigures(partitioned);
  const sources = [
    ...partitioned.equities,
    ...partitioned.btc,
    ...partitioned.xbt,
    ...partitioned.statement,
    ...statementSleeveContributionSources(reportSleeves),
    ...partitioned.cash,
  ];
  const bars = fleetContributionBars(sources);
  const rankMoves = fleetContributionRankMoves(sources);
  const rows = fleetContributionDisplay(bars).map((bar) =>
    bar.id === "rest"
      ? { ...bar, label: hero.contributionMore(bar.count ?? 0) }
      : bar,
  );
  const showRankNote = rows.some(
    (bar) => bar.id !== "rest" && rankMoves.has(bar.id),
  );
  const cashLabel =
    fleetCopy.viewModes.find((mode) => mode.value === "cash")?.label ??
    hero.noPnl;
  const signed = (value: number) =>
    formatSignedMoney(value, portfolioBase, formatLocale);

  return (
    <div className="fleet-contribution-panel" data-testid="fleet-contribution">
      <p className="captain-type-label text-muted-foreground">
        {hero.contributionTitle}
      </p>
      <ul className="fleet-contribution">
        {rows.map((bar) => {
          const amount = signed(bar.pnl);
          const places = bar.id === "rest" ? undefined : rankMoves.get(bar.id);
          const rank =
            places == null
              ? null
              : places > 0
                ? hero.contributionRankHigher(places)
                : hero.contributionRankLower(-places);
          return (
            <li
              key={bar.id}
              className={cn(
                "fleet-contribution__row",
                // A net of many small rows, not a position: read it quieter.
                bar.id === "rest" && "fleet-contribution__row--rest",
              )}
              aria-label={
                rank
                  ? `${hero.contributionRowAria(bar.label, amount)}, ${rank}`
                  : hero.contributionRowAria(bar.label, amount)
              }
            >
              <span className="fleet-contribution__name">
                <span className="fleet-contribution__label">{bar.label}</span>
                {rank && places != null ? (
                  <span
                    className="fleet-contribution__move captain-type-meta"
                    title={rank}
                    data-testid="fleet-contribution-move"
                    data-places={places}
                    aria-hidden="true"
                  >
                    <span
                      className={cn(
                        "captain-amount-sign captain-amount-sign--delta",
                        places < 0 && "captain-amount-sign--delta-down",
                      )}
                    />
                    <span className="font-mono tabular-nums">
                      {Math.abs(places)}
                    </span>
                  </span>
                ) : null}
              </span>
              <span className="fleet-contribution__axis" aria-hidden>
                {bar.side === "flat" ? null : (
                  <span
                    className={cn(
                      "fleet-contribution__bar",
                      bar.side === "gain"
                        ? "fleet-contribution__bar--gain"
                        : "fleet-contribution__bar--loss",
                    )}
                    style={{ width: `${bar.widthPct}%` }}
                  />
                )}
              </span>
              <span
                className={cn(
                  "fleet-contribution__value font-mono font-medium tabular-nums",
                  bar.side === "gain" && "fleet-contribution__value--gain",
                  bar.side === "loss" && "fleet-contribution__value--loss",
                )}
              >
                <FormattedAmount text={amount} zero="figure" />
              </span>
            </li>
          );
        })}
        {figures.hasCash ? (
          <li
            className="fleet-contribution__row"
            aria-label={hero.contributionRowAria(cashLabel, hero.noPnl)}
          >
            <span className="fleet-contribution__name">
              <span className="fleet-contribution__label">{cashLabel}</span>
            </span>
            <span className="fleet-contribution__axis" aria-hidden />
            <span className="fleet-contribution__value fleet-contribution__value--flat font-medium">
              {hero.noPnl}
            </span>
          </li>
        ) : null}
      </ul>
      {bars.length > 0 ? (
        <p className="fleet-contribution-panel__note captain-type-meta">
          {hero.contributionNote}
          {showRankNote ? ` ${hero.contributionRankNote}` : null}
        </p>
      ) : null}
    </div>
  );
}
