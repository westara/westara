"use client";

import { useMemo } from "react";

import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  type EquityFundamentalsSnapshot,
  type FundamentalsMetricId,
  hasAnyFundamentals,
  listFundamentalsDisplayChips,
} from "@/lib/captain/fundamentals/fundamentals-shared";
import { cn } from "@/lib/utils";

type FundamentalsLabels = {
  title: string;
  asOf: (date: string) => string;
  metrics: Record<FundamentalsMetricId, string>;
};

type FleetFundamentalsStripProps = {
  fundamentals: EquityFundamentalsSnapshot | null | undefined;
  labels: FundamentalsLabels;
  className?: string;
};

export function FleetFundamentalsStrip({
  fundamentals,
  labels,
  className,
}: FleetFundamentalsStripProps) {
  const locale = useFormatLocale();

  const chips = useMemo(() => {
    if (!fundamentals || !hasAnyFundamentals(fundamentals)) return [];
    return listFundamentalsDisplayChips(fundamentals, locale);
  }, [fundamentals, locale]);

  if (!chips.length || !fundamentals) return null;

  return (
    <section className={cn("space-y-3", className)} aria-label={labels.title}>
      <div className="flex items-end justify-between gap-3 px-0.5">
        <p className="captain-type-label text-[var(--captain-gold-dim)]">
          {labels.title}
        </p>
        {fundamentals.asOf ? (
          <p className="captain-type-meta tabular-nums">
            <FormattedNumericText text={labels.asOf(fundamentals.asOf)} />
          </p>
        ) : null}
      </div>
      <div className="captain-preview-card captain-preview-card--calm flex flex-wrap gap-2 p-3.5 md:gap-2.5 md:p-4">
        {chips.map((chip) => (
          <div
            key={chip.id}
            className="flex min-w-[4.75rem] flex-col gap-0.5 rounded-[calc(var(--radius)*0.9)] border border-border/35 bg-background/50 px-2.5 py-2"
          >
            <span className="captain-type-label text-muted-foreground">
              {labels.metrics[chip.id]}
            </span>
            <span className="font-mono text-sm tabular-nums tracking-tight text-foreground">
              <FormattedAmount text={chip.value} />
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
