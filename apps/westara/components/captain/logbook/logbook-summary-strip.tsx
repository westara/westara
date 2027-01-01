"use client";

import { ChevronDown } from "lucide-react";
import { useCallback, useId, useMemo } from "react";

import { useCaptainStripExpanded } from "@/components/captain/use-captain-strip-expanded";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";

import type {
  LogbookFilterTotals,
  LogbookTypeTotals,
} from "@/lib/captain/reports/logbook-shared";
import {
  type LogbookSummaryHeadlineKind,
  logbookCashFlowLooksIncomplete,
  logbookFilterQuantityIsComparable,
  logbookSummaryHeadlineAmount,
  logbookSummaryHeadlineParts,
  logbookTypeCashFlow,
} from "@/lib/captain/reports/logbook-summary-strip-shared";
import { formatLogbookTypeTotalsQuantity } from "@/lib/captain/reports/logbook-table-shared";
import { cn } from "@/lib/utils";

export const LOGBOOK_SUMMARY_STRIP_STORAGE_KEY = "logbook-summary-expanded";

type LogbookSummaryStripProps = {
  totalCount: number;
  filterTotals: LogbookFilterTotals;
  loading?: boolean;
  className?: string;
  expanded?: boolean;
  onToggle?: () => void;
  yearFilterActive?: boolean;
  typeFilterActive?: boolean;
};

export function LogbookSummaryStrip({
  totalCount,
  filterTotals,
  loading = false,
  className,
  expanded: controlledExpanded,
  onToggle,
  yearFilterActive = false,
  typeFilterActive = false,
}: LogbookSummaryStripProps) {
  const logbookCopy = useLogbookCopy();
  const { money, formatLocale } = useFormatBaseMoney();
  const detailsId = useId();
  const hasTypeBreakdown = filterTotals.byType.length > 0;
  const isControlled =
    controlledExpanded !== undefined && onToggle !== undefined;
  const { expanded: internalExpanded, toggleExpanded } =
    useCaptainStripExpanded(LOGBOOK_SUMMARY_STRIP_STORAGE_KEY);
  const expanded = isControlled ? controlledExpanded : internalExpanded;

  const cashFlow = useMemo(
    () => logbookTypeCashFlow(filterTotals.byType),
    [filterTotals.byType],
  );
  const headlineParts = logbookSummaryHeadlineParts(cashFlow);
  const showQuantity = logbookFilterQuantityIsComparable(filterTotals);
  const incompleteHint = logbookCashFlowLooksIncomplete({
    cashFlow,
    yearFilterActive,
    typeFilterActive,
  });

  const handleToggle = useCallback(() => {
    if (!hasTypeBreakdown) return;
    if (isControlled) {
      onToggle();
    } else {
      toggleExpanded();
    }
  }, [hasTypeBreakdown, isControlled, onToggle, toggleExpanded]);

  return (
    <div
      className={cn(
        "captain-kpi-card overflow-hidden rounded-xl border border-card-line/70 bg-card/40",
        className,
      )}
    >
      <button
        type="button"
        className={cn(
          "flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors sm:px-5 sm:py-3.5",
          hasTypeBreakdown &&
            "hover:bg-card/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/35",
          !hasTypeBreakdown && "cursor-default",
        )}
        aria-expanded={hasTypeBreakdown ? expanded : undefined}
        aria-controls={hasTypeBreakdown ? detailsId : undefined}
        aria-label={logbookCopy.summaryStrip.ariaLabel}
        onClick={handleToggle}
        disabled={!hasTypeBreakdown}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-medium leading-snug tabular-nums">
            {logbookCopy.summaryStrip.events(totalCount, formatLocale)}
          </p>
          {headlineParts.length > 0 ? (
            <>
              <p className="captain-type-meta hidden text-muted-foreground md:block">
                {headlineParts.map((kind, index) => (
                  <span key={kind}>
                    {index > 0 ? (
                      <span className="text-border" aria-hidden>
                        {" · "}
                      </span>
                    ) : null}
                    <span className="whitespace-nowrap">
                      {headlineLabel(logbookCopy.summaryStrip, kind)}{" "}
                      <span className="font-mono tabular-nums text-foreground/90">
                        <FormattedAmount
                          text={money(
                            logbookSummaryHeadlineAmount(cashFlow, kind),
                            false,
                          )}
                        />
                      </span>
                    </span>
                  </span>
                ))}
              </p>
              <div
                className="logbook-summary-figures mt-2 grid gap-x-3 gap-y-1 md:hidden"
                style={
                  {
                    "--logbook-summary-cols": headlineParts.length,
                  } as React.CSSProperties
                }
              >
                {headlineParts.map((kind) => (
                  <div key={kind} className="min-w-0 overflow-x-auto">
                    <p className="captain-type-meta text-muted-foreground">
                      {headlineLabel(logbookCopy.summaryStrip, kind)}
                    </p>
                    <p className="whitespace-nowrap font-mono text-base font-medium tabular-nums leading-tight text-foreground">
                      <FormattedAmount
                        text={money(
                          logbookSummaryHeadlineAmount(cashFlow, kind),
                          false,
                        )}
                      />
                    </p>
                  </div>
                ))}
              </div>
            </>
          ) : null}
          {incompleteHint ? (
            <p className="captain-type-meta text-muted-foreground">
              {logbookCopy.summaryStrip.incompleteHint}
            </p>
          ) : null}
          {loading ? (
            <p className="captain-type-meta text-muted-foreground">
              {logbookCopy.summaryStrip.loading}
            </p>
          ) : null}
        </div>
        {hasTypeBreakdown ? (
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-out motion-reduce:transition-none",
              expanded && "rotate-180",
            )}
            aria-hidden
          />
        ) : null}
      </button>
      {hasTypeBreakdown ? (
        <div
          id={detailsId}
          className={cn(
            "grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none",
            expanded
              ? "grid-rows-[1fr] border-t border-border/50"
              : "grid-rows-[0fr]",
          )}
        >
          <div className="overflow-hidden">
            <div className="space-y-1.5 px-3 py-3 sm:px-4">
              {filterTotals.byType.map((typeTotals) => (
                <TypeTotalsRow
                  key={typeTotals.transactionType}
                  totals={typeTotals}
                  typeLabel={logbookCopy.typeFilterLabel(
                    typeTotals.transactionType,
                  )}
                  formatLocale={formatLocale}
                  qtyLabel={logbookCopy.table.columns.qty}
                  showQuantity={showQuantity}
                />
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function headlineLabel(
  copy: {
    invested: string;
    proceeds: string;
    dividends: string;
  },
  kind: LogbookSummaryHeadlineKind,
): string {
  switch (kind) {
    case "invested":
      return copy.invested;
    case "proceeds":
      return copy.proceeds;
    case "dividends":
      return copy.dividends;
  }
}

function TypeTotalsRow({
  totals,
  typeLabel,
  formatLocale,
  qtyLabel,
  showQuantity,
}: {
  totals: LogbookTypeTotals;
  typeLabel: string;
  formatLocale: string;
  qtyLabel: string;
  showQuantity: boolean;
}) {
  const { signedCompact } = useFormatBaseMoney();
  const typeQty = showQuantity
    ? formatLogbookTypeTotalsQuantity(
        totals.transactionType,
        totals.totalQuantity,
        totals.quantityCurrencies,
        formatLocale,
        totals.quantityUnit,
        totals.quantityByCurrency,
      )
    : "—";
  const showTypeQty = typeQty !== "—";

  return (
    <div className="captain-type-meta flex items-baseline justify-between gap-3">
      <span className="min-w-0 truncate capitalize text-muted-foreground">
        {typeLabel}
        <span className="ml-1 font-mono tabular-nums text-foreground/80">
          ({totals.count})
        </span>
      </span>
      <span className="flex shrink-0 items-baseline gap-x-3 font-mono tabular-nums text-foreground/90">
        {showTypeQty ? (
          <span className="text-muted-foreground">
            {qtyLabel} <FormattedAmount text={typeQty} />
          </span>
        ) : null}
        <span className="min-w-[4.5rem] text-right">
          <FormattedAmount text={signedCompact(totals.totalAmountEur)} />
        </span>
      </span>
    </div>
  );
}
