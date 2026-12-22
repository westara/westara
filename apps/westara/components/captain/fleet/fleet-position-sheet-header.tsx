"use client";

import { History } from "lucide-react";
import type { ReactNode } from "react";

import type {
  FleetPositionSheetBaseMoney,
  FleetPositionSheetFleetCopy,
} from "@/components/captain/fleet/fleet-position-sheet-shared";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatSignedPct } from "@/lib/captain/core/formatters";
import {
  POSITION_CHART_RANGE_90D,
  POSITION_CHART_RANGE_HOLDING,
  type PositionChartRange,
} from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import { cn } from "@/lib/utils";

/** One rhythm for every word and every mid-dot. Gap lives in CSS, not in spaces. */
export function positionIdentitySegments(text: string): ReactNode {
  const parts = text.split(" · ").filter((part) => part.length > 0);
  const seen = new Map<string, number>();
  const nodes: ReactNode[] = [];
  for (const part of parts) {
    const occurrence = seen.get(part) ?? 0;
    seen.set(part, occurrence + 1);
    const key = `${part}-${occurrence}`;
    if (nodes.length > 0) {
      nodes.push(
        <span
          key={`${key}-dot`}
          className="captain-position-identity__dot"
          aria-hidden
        >
          ·
        </span>,
      );
    }
    nodes.push(
      <span key={key} className="captain-position-identity__seg">
        {part}
      </span>,
    );
  }
  return nodes;
}

function ChartRangeIconButton({
  pressed,
  label,
  disabled,
  onClick,
  children,
}: {
  pressed: boolean;
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-pressed={pressed}
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
            className={cn(
              "captain-touch captain-focus-ring inline-flex size-11 items-center justify-center rounded-full sm:size-9",
              "transition-colors duration-captain-whisper ease-captain-calm",
              pressed
                ? "bg-[var(--surface-3)] text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
              disabled && "pointer-events-none opacity-40",
            )}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom" align="center" hideArrow>
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

export function FleetPositionChartHead({
  fleetCopy,
  formatLocale,
  priceChange,
  hasChart,
  chartRange,
  setChartRange,
  holdingRangeLabel,
  firstEventDate,
  needsHistoryExtend,
  onExtendHistory,
}: {
  fleetCopy: FleetPositionSheetFleetCopy;
  formatLocale: FleetPositionSheetBaseMoney["formatLocale"];
  priceChange: number | null;
  hasChart: boolean;
  chartRange: PositionChartRange;
  setChartRange: (range: PositionChartRange) => void;
  holdingRangeLabel: string;
  firstEventDate: string | null;
  needsHistoryExtend: boolean;
  onExtendHistory?: () => void | Promise<void>;
}) {
  return (
    <div className="captain-position-chart-head flex flex-wrap items-center justify-between gap-3">
      <div className="captain-position-chart-head__copy">
        <p className="captain-position-chart-head__label captain-type-label text-[var(--captain-gold-dim)]">
          {fleetCopy.sheet.priceSection}
        </p>
        {priceChange != null ? (
          <p
            className={cn(
              "captain-position-chart-head__change mt-1 font-mono text-sm tabular-nums",
              fleetPnlClass(priceChange * 100),
            )}
          >
            <FormattedNumericText
              text={fleetCopy.sheet.periodChange(
                formatSignedPct(priceChange * 100, formatLocale),
              )}
            />
          </p>
        ) : null}
      </div>
      {hasChart ? (
        <fieldset
          aria-label={fleetCopy.sheet.chartRangeAria}
          className="captain-position-chart-range inline-flex h-11 shrink-0 items-center rounded-full border border-border/55 bg-muted/25 dark:bg-[var(--surface-2)] p-0 sm:h-10 sm:p-0.5"
        >
          <legend className="sr-only">{fleetCopy.sheet.chartRangeAria}</legend>
          <ChartRangeIconButton
            pressed={chartRange === POSITION_CHART_RANGE_90D}
            label={fleetCopy.sheet.chartRange90d}
            onClick={() => setChartRange(POSITION_CHART_RANGE_90D)}
          >
            <span
              className="font-mono text-[13px] font-medium tabular-nums leading-none"
              aria-hidden
            >
              90
            </span>
          </ChartRangeIconButton>
          <ChartRangeIconButton
            pressed={chartRange === POSITION_CHART_RANGE_HOLDING}
            label={holdingRangeLabel}
            disabled={firstEventDate == null}
            onClick={() => {
              setChartRange(POSITION_CHART_RANGE_HOLDING);
              if (needsHistoryExtend) {
                void onExtendHistory?.();
              }
            }}
          >
            <History className="size-3.5" strokeWidth={1.75} aria-hidden />
          </ChartRangeIconButton>
        </fieldset>
      ) : null}
    </div>
  );
}
