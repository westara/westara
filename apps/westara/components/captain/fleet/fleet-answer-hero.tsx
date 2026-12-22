"use client";

import { useId, useMemo, useState } from "react";

import { CaptainAnswerHero } from "@/components/captain/captain-answer-hero";
import { FleetContributionList } from "@/components/captain/fleet/fleet-contribution-list";
import { FleetAllocBar } from "@/components/captain/fleet/fleet-sleeve-tabs";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatMoney,
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import {
  type FleetAllocationSegment,
  fleetContributionBars,
  fleetHeroFigures,
  statementSleeveContributionSources,
} from "@/lib/captain/fleet/fleet-hero-shared";
import type { PartitionedFleetRows } from "@/lib/captain/fleet/fleet-shared";
import { normalizeFleetCurrency } from "@/lib/captain/fleet/market-value-fx-shared";
import type { StatementSleeveView } from "@/lib/captain/statements/statement-shared";

type FleetAnswerHeroProps = {
  partitioned: PartitionedFleetRows;
  baseCurrency: string;
  report?: { marketValue?: number; unrealizedPnl?: number; costBasis?: number };
  reportSleeves?: readonly StatementSleeveView[];
  /** Where the value sits. Drawn as one thin bar along the card's foot. */
  allocation?: readonly FleetAllocationSegment[];
};

export function FleetAnswerHero({
  partitioned,
  baseCurrency,
  report,
  reportSleeves = [],
  allocation = [],
}: FleetAnswerHeroProps) {
  const fleetCopy = useFleetCopy();
  const formatLocale = useFormatLocale();
  const portfolioBase = normalizeFleetCurrency(baseCurrency);
  const hero = fleetCopy.hero;
  const contributionPanelId = useId();
  const [contributionOpen, setContributionOpen] = useState(false);

  const figures = useMemo(
    () => fleetHeroFigures(partitioned, report),
    [partitioned, report],
  );
  const canOpenContribution = useMemo(() => {
    const bars = fleetContributionBars([
      ...partitioned.equities,
      ...partitioned.btc,
      ...partitioned.xbt,
      ...partitioned.statement,
      ...statementSleeveContributionSources(reportSleeves),
      ...partitioned.cash,
    ]);
    return bars.length > 0 || figures.hasCash;
  }, [figures.hasCash, partitioned, reportSleeves]);

  const tone =
    figures.unrealizedPnl < 0
      ? "negative"
      : figures.unrealizedPnl === 0
        ? "zero"
        : "neutral";

  const money = (value: number) =>
    formatMoney(value, portfolioBase, true, formatLocale);
  const signed = (value: number) =>
    formatSignedMoney(value, portfolioBase, formatLocale);

  const metaParts = [
    figures.unrealizedPct == null
      ? null
      : hero.onCost(formatSignedPct(figures.unrealizedPct, formatLocale)),
    figures.costBasis > 0 || figures.marketValue > 0
      ? hero.value(money(figures.marketValue))
      : null,
    figures.costBasis > 0 ? hero.cost(money(figures.costBasis)) : null,
  ].filter((part): part is string => Boolean(part));

  const metaText = metaParts.join(" · ");

  return (
    <div data-testid="fleet-book-line">
      <CaptainAnswerHero
        testId="fleet-answer-hero"
        label={hero.label}
        tone={tone}
        // Under the figures it describes; the open list would push it far away.
        footer={
          allocation.length > 1 && !contributionOpen ? (
            <FleetAllocBar segments={allocation} />
          ) : null
        }
        meta={
          metaText ? (
            <FormattedNumericText text={metaText} zero="figure" />
          ) : null
        }
        sleeve={
          canOpenContribution
            ? {
                expanded: contributionOpen,
                onToggle: () => setContributionOpen((open) => !open),
                panelId: contributionPanelId,
                openLabel: hero.contributionOpen,
                testId: "fleet-contribution-open",
                panel: (
                  <FleetContributionList
                    partitioned={partitioned}
                    reportSleeves={reportSleeves}
                    baseCurrency={baseCurrency}
                  />
                ),
              }
            : null
        }
        value={
          <FormattedAmount
            text={signed(figures.unrealizedPnl)}
            surface="hero"
            zero="figure"
          />
        }
      />
    </div>
  );
}
