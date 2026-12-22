"use client";

import type { ReactNode } from "react";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { OPS_STAFF_LOCALE } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

export function formatOpsChartDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString(OPS_STAFF_LOCALE, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function OpsBarTip({
  caption,
  value,
  children,
  className,
}: {
  caption: string;
  value: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        delay={0}
        aria-label={`${caption}, ${value}`}
        className={cn(
          "group flex w-full cursor-default border-0 bg-transparent p-0 text-left shadow-none hover:bg-transparent focus-visible:outline-none",
          className,
        )}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent
        variant="panel"
        side="top"
        sideOffset={8}
        className="text-sm"
      >
        <p className="text-sm text-muted-foreground">{caption}</p>
        <p className="font-mono text-sm font-medium tabular-nums text-foreground">
          {value}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}

/** Vertical day bars. Hover or focus shows the day and the value. */
export function OpsDayBars({
  days,
  ariaLabel,
  valueLabel,
  empty,
}: {
  days: readonly { day: string; value: number }[];
  ariaLabel: string;
  valueLabel: (value: number) => string;
  empty?: string;
}) {
  if (days.length === 0) {
    return empty ? (
      <p className="text-sm text-[var(--ops-muted)]">{empty}</p>
    ) : null;
  }

  const max = Math.max(...days.map((day) => day.value), 0.0001);

  return (
    <fieldset
      className="m-0 flex h-16 min-w-0 items-stretch gap-px border-0 p-0 [min-inline-size:0]"
      aria-label={ariaLabel}
    >
      {days.map((day) => {
        const pct = Math.max(4, Math.round((day.value / max) * 100));
        const caption = formatOpsChartDay(day.day);
        const value = valueLabel(day.value);
        const active = day.value > 0;
        return (
          <OpsBarTip
            key={day.day}
            caption={caption}
            value={value}
            className="h-full min-h-0 min-w-0 flex-1 flex-col items-center justify-end"
          >
            <span
              className={cn(
                "pointer-events-none w-full max-w-8 rounded-t-sm transition-colors duration-200",
                active
                  ? "bg-[var(--ops-muted)]/55 group-hover:bg-[var(--ops-fg)] group-focus-visible:bg-[var(--ops-fg)] group-data-[popup-open]:bg-[var(--ops-fg)]"
                  : "bg-[var(--ops-border)]/80 group-hover:bg-[var(--ops-muted)] group-focus-visible:bg-[var(--ops-muted)] group-data-[popup-open]:bg-[var(--ops-muted)]",
              )}
              style={{ height: `${pct}%`, minHeight: active ? 6 : 2 }}
            />
          </OpsBarTip>
        );
      })}
    </fieldset>
  );
}

/** Horizontal share bar. Hover or focus shows the label and the value. */
export function OpsShareBar({
  label,
  value,
  pct,
  barClassName,
  mono = false,
}: {
  label: string;
  value: string;
  pct: number;
  barClassName?: string;
  mono?: boolean;
}) {
  const width = Math.min(100, Math.max(0, pct));
  return (
    <OpsBarTip caption={label} value={value} className="flex-col gap-1">
      <span className="flex w-full justify-between gap-2 text-sm">
        <span
          className={cn(
            "min-w-0 truncate text-[var(--ops-muted)]",
            mono && "font-mono",
          )}
        >
          {label}
        </span>
        <span className="shrink-0 font-mono tabular-nums text-[var(--ops-fg)]">
          {value}
        </span>
      </span>
      <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted/80">
        <span
          className={cn(
            "block h-full rounded-full bg-[var(--ops-muted)]/70",
            barClassName,
          )}
          style={{ width: `${width}%` }}
        />
      </span>
    </OpsBarTip>
  );
}
