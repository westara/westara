"use client";

import { ChevronDown } from "lucide-react";
import { useMemo } from "react";

import { Badge } from "@/components/ui/badge";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { PreviewCard } from "@/components/ui/preview-card";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type {
  BudgetEntryKind,
  BudgetFlow,
} from "@/lib/captain/budget/budget-categories-shared";
import type {
  BudgetDraftFromActualsPlan,
  BudgetDraftScopeMode,
} from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import {
  formatBudgetDraftFromActualsMonthCoverage,
  isBudgetDraftVisibleLine,
  summarizeBudgetDraftFromActualsTotals,
} from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import { formatMonthShort } from "@/lib/captain/core/formatters";

import { cn } from "@/lib/utils";

type BudgetDraftFromActualsPreviewProps = {
  year: number;
  plan: BudgetDraftFromActualsPlan;
  scopeMode: BudgetDraftScopeMode;
  /** When true, omits the top PreviewCard because the parent renders a live Hero at the top. */
  hideSummary?: boolean;
};

type PreviewCategoryGroup = {
  key: string;
  category: string;
  flow: "income" | "expense";
  entryKindLabel: string;
  lines: BudgetDraftFromActualsPlan["lines"];
  actualMonths: number[];
  projectedMonths: number[];
  annualPlanned: number;
};

function groupDraftLinesForPreview(
  plan: BudgetDraftFromActualsPlan,
  entryKindLabel: (kind: BudgetEntryKind, flow?: BudgetFlow) => string,
): PreviewCategoryGroup[] {
  const byKey = new Map<string, PreviewCategoryGroup>();

  for (const line of plan.lines) {
    if (!isBudgetDraftVisibleLine(line)) continue;
    const key = `${line.flow}:${line.entryKind}:${line.recurrence ?? "once"}:${line.category}`;
    const group = byKey.get(key) ?? {
      key,
      category: line.category,
      flow: line.flow,
      entryKindLabel: entryKindLabel(line.entryKind, line.flow),
      lines: [],
      actualMonths: [],
      projectedMonths: [],
      annualPlanned: 0,
    };

    group.lines.push(line);
    group.annualPlanned +=
      line.flow === "income" ? line.planned : -line.planned;
    if (line.source === "actual") group.actualMonths.push(line.month);
    else group.projectedMonths.push(line.month);

    byKey.set(key, group);
  }

  return [...byKey.values()].sort((a, b) => {
    if (a.flow !== b.flow) return a.flow.localeCompare(b.flow);
    return a.category.localeCompare(b.category);
  });
}

function MonthChip({
  month,
  source,
  amount,
  chipActual,
  chipEstimated,
}: {
  month: number;
  source: "actual" | "projected";
  amount: number;
  chipActual: (amount: string) => string;
  chipEstimated: (amount: string) => string;
}) {
  const { money, formatLocale } = useFormatBaseMoney();
  const formatted = money(amount);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-sm tabular-nums",
        source === "actual"
          ? "border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/8 text-foreground"
          : "border-border/60 bg-muted/20 text-muted-foreground",
      )}
      title={
        source === "actual" ? chipActual(formatted) : chipEstimated(formatted)
      }
    >
      <span className="font-sans captain-type-label text-muted-foreground">
        {formatMonthShort(month, formatLocale)}
      </span>
      <FormattedAmount
        text={formatted}
        className="font-mono"
        announce={false}
      />
    </span>
  );
}

export function BudgetDraftFromActualsPreview({
  year,
  plan,
  scopeMode,
  hideSummary = false,
}: BudgetDraftFromActualsPreviewProps) {
  const copy = useBudgetCopy();
  const { money, signed, formatLocale } = useFormatBaseMoney();
  const p = copy.draftFromActuals.preview;

  const totals = useMemo(
    () => summarizeBudgetDraftFromActualsTotals(plan),
    [plan],
  );
  const groups = useMemo(
    () => groupDraftLinesForPreview(plan, copy.entryKindLabel),
    [plan, copy.entryKindLabel],
  );
  const coverage = formatBudgetDraftFromActualsMonthCoverage(
    plan,
    year,
    formatLocale,
  );

  if (plan.stats.actualLineCount + plan.stats.projectedLineCount === 0) {
    return (
      <PreviewCard
        variant="impact"
        title={p.title}
        subtitle={p.emptySubtitle}
        rows={[]}
        footer={p.emptyFooter}
        footerVariant="warning"
        className="border border-border/40 bg-muted/10"
        floating={false}
      />
    );
  }

  const heroMonths =
    scopeMode === "full_year"
      ? p.fullYearMonths(plan.stats.categoryLineCount)
      : p.loggedMonths(
          plan.stats.seededMonthCount,
          plan.stats.categoryLineCount,
        );

  return (
    <div className="space-y-3">
      {hideSummary ? null : (
        <PreviewCard
          variant="impact"
          title={p.title}
          subtitle={
            scopeMode === "full_year"
              ? p.fullYearSubtitle
              : p.actualsOnlySubtitle
          }
          hero={
            <div className="space-y-1">
              <p className="fleet-kpi-value min-w-0 font-mono text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">
                <FormattedAmount
                  text={signed(totals.netTotal)}
                  className="font-mono"
                  zero="figure"
                />
              </p>
              <p className="captain-type-meta text-muted-foreground">
                {p.netPlanTotal(heroMonths)}
              </p>
            </div>
          }
          rows={[
            {
              label: p.fromActuals,
              value: (
                <FormattedAmount
                  text={signed(totals.netFromActuals)}
                  className="font-mono"
                  announce={false}
                />
              ),
              changeKey: String(totals.netFromActuals),
            },
            {
              label: p.projected,
              value: (
                <FormattedAmount
                  text={signed(totals.netProjected)}
                  className="font-mono"
                  announce={false}
                />
              ),
              changeKey: String(totals.netProjected),
            },
            {
              label: p.plannedIncome,
              value: (
                <FormattedAmount
                  text={money(totals.incomePlanned)}
                  className="font-mono"
                  announce={false}
                />
              ),
              changeKey: String(totals.incomePlanned),
            },
            {
              label: p.plannedSpending,
              value: (
                <FormattedAmount
                  text={money(totals.expensePlanned)}
                  className="font-mono"
                  announce={false}
                />
              ),
              changeKey: String(totals.expensePlanned),
            },
          ]}
          totalRows={[
            {
              label: p.linesToWrite,
              value: `${plan.stats.actualLineCount + plan.stats.projectedLineCount}`,
              emphasize: true,
              changeKey: String(
                plan.stats.actualLineCount + plan.stats.projectedLineCount,
              ),
            },
          ]}
          footer={coverage ? <span>{p.coverage(coverage)}</span> : undefined}
          className="border border-[var(--captain-gold)]/20 bg-card/40"
          floating={false}
        />
      )}

      <details className="captain-disclosure group rounded-xl border border-border/50 bg-muted/10">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-foreground marker:content-none [&::-webkit-details-marker]:hidden">
          <ChevronDown
            className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden
          />
          <span>{p.byCategory}</span>
          <Badge variant="outline" className="ml-auto font-mono text-xs">
            {p.linesBadge(groups.length)}
          </Badge>
        </summary>

        <div className="captain-disclosure__panel">
          <div className="space-y-3 border-t border-border/40 px-4 py-3">
            {groups.map((group) => (
              <div
                key={group.key}
                className="space-y-2 rounded-lg border border-border/40 bg-card/30 px-3 py-2.5"
              >
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <p className="text-sm font-medium text-foreground">
                    {group.category}
                  </p>
                  <span className="captain-type-label text-muted-foreground">
                    {group.flow === "income" ? p.flowIncome : p.flowSpending} ·{" "}
                    {group.entryKindLabel}
                  </span>
                  <span className="ml-auto text-sm tabular-nums text-muted-foreground">
                    <FormattedAmount
                      text={signed(group.annualPlanned)}
                      className="font-mono"
                      announce={false}
                    />{" "}
                    {p.yearSuffix}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {group.lines
                    .slice()
                    .sort((a, b) => a.month - b.month)
                    .map((line) => (
                      <MonthChip
                        key={`${line.month}-${line.source}`}
                        month={line.month}
                        source={
                          line.source === "actual" ? "actual" : "projected"
                        }
                        amount={line.planned}
                        chipActual={p.chipActual}
                        chipEstimated={p.chipEstimated}
                      />
                    ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}
