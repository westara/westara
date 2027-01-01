"use client";

import type { ReactNode } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { TooltipContent } from "@/components/ui/tooltip";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type {
  ForecastAmountTooltipModel,
  ForecastCategoryTooltipModel,
  ForecastNetTooltipModel,
} from "@/lib/captain/budget/budget-forecast-cell-shared";

import { cn } from "@/lib/utils";

const FORECAST_TOOLTIP_SHELL =
  "w-[13.5rem] max-w-[15rem] gap-0 overflow-hidden rounded-lg border-border/70 p-0 shadow-lg";

type ForecastTooltipShellProps = {
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  children: ReactNode;
};

export function ForecastTooltipShell({
  side = "top",
  align = "end",
  sideOffset = 8,
  children,
}: ForecastTooltipShellProps) {
  return (
    <TooltipContent
      variant="panel"
      side={side}
      align={align}
      sideOffset={sideOffset}
      className={FORECAST_TOOLTIP_SHELL}
    >
      {children}
    </TooltipContent>
  );
}

function TooltipPeriodHeader({ period }: { period: string }) {
  return (
    <div className="border-b border-border/50 bg-muted/20 px-3 py-2">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {period}
      </p>
    </div>
  );
}

function TooltipCategoryTitle({
  categoryKey,
  categoryLabel,
  flow,
}: {
  categoryKey: string;
  categoryLabel: string;
  flow?: BudgetFlow;
}) {
  return (
    <div className="flex items-center gap-2 px-3 pt-2.5 pb-1">
      <BudgetCategoryTile category={categoryKey} flow={flow} />
      <p className="min-w-0 text-sm font-medium leading-snug text-foreground">
        {categoryLabel}
      </p>
    </div>
  );
}

function TooltipDetailRow({
  label,
  value,
  valueClassName,
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-3 py-1">
      <span className="shrink-0 captain-type-meta text-muted-foreground">
        {label}
      </span>
      <span
        className={cn(
          "text-right font-mono text-sm font-medium tabular-nums",
          valueClassName,
        )}
      >
        {value}
      </span>
    </div>
  );
}

function TooltipNotesBlock({ notes, label }: { notes: string; label: string }) {
  return (
    <div className="mx-3 mb-2 rounded-md border border-border/50 bg-muted/25 px-2.5 py-2">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-xs leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
        {notes}
      </p>
    </div>
  );
}

function TooltipAction({ children }: { children: ReactNode }) {
  return (
    <div className="border-t border-border/50 bg-[var(--captain-gold)]/[0.05] px-3 py-2">
      <p className="text-xs font-medium tracking-wide text-[var(--captain-gold)]">
        {children}
      </p>
    </div>
  );
}

function TooltipEmptyState({ message }: { message: string }) {
  return (
    <p className="px-3 py-2 captain-type-meta text-muted-foreground">
      {message}
    </p>
  );
}

export function ForecastAmountTooltipPanel({
  model,
  side,
  align,
}: {
  model: ForecastAmountTooltipModel;
  side?: ForecastTooltipShellProps["side"];
  align?: ForecastTooltipShellProps["align"];
}) {
  const budgetCopy = useBudgetCopy();

  return (
    <ForecastTooltipShell side={side} align={align}>
      <div className="py-2">
        {model.spreadFrom ? (
          <TooltipDetailRow
            label={budgetCopy.forecastTooltip.source}
            value={model.spreadFrom}
          />
        ) : null}
        {model.scheduleSkip && model.emptyMessage ? (
          <TooltipEmptyState message={model.emptyMessage} />
        ) : null}
        {model.notes ? (
          <TooltipNotesBlock
            notes={model.notes}
            label={budgetCopy.form.notes}
          />
        ) : null}
      </div>
    </ForecastTooltipShell>
  );
}

export function ForecastCategoryTooltipPanel({
  model,
}: {
  model: ForecastCategoryTooltipModel;
}) {
  return (
    <ForecastTooltipShell side="top" align="start" sideOffset={8}>
      <TooltipCategoryTitle
        categoryKey={model.categoryKey}
        categoryLabel={model.category}
        flow={model.flow}
      />
      {/* No Rhythmus / entry-kind chip — section headers already frame the line. */}
      {model.hint ? (
        <p className="px-3 pb-2.5 captain-type-meta text-muted-foreground">
          {model.hint}
        </p>
      ) : null}
      {model.action ? <TooltipAction>{model.action}</TooltipAction> : null}
    </ForecastTooltipShell>
  );
}

export function ForecastNetTooltipPanel({
  model,
}: {
  model: ForecastNetTooltipModel;
}) {
  const budgetCopy = useBudgetCopy();
  const { signed, money } = useFormatBaseMoney();

  return (
    <ForecastTooltipShell side="top" align="end">
      <TooltipPeriodHeader period={model.period} />
      <div className="py-1">
        <TooltipDetailRow
          label={budgetCopy.flowLabel("income")}
          value={money(model.income, false)}
          valueClassName="text-[var(--captain-gold)]"
        />
        <TooltipDetailRow
          label={budgetCopy.flowLabel("expense")}
          value={money(model.expense, false)}
        />
        <TooltipDetailRow
          label={budgetCopy.forecastTooltip.net}
          value={signed(model.net)}
          valueClassName={
            model.net > 0
              ? "text-[var(--captain-gold)]"
              : model.net < 0
                ? "text-[var(--captain-crimson)]"
                : "text-muted-foreground"
          }
        />
      </div>
    </ForecastTooltipShell>
  );
}
