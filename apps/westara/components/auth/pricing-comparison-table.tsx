"use client";

import { Check } from "lucide-react";

import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  formatPricingComparisonCell,
  getPricingComparisonCell,
  type MarketingSaasPlanId,
  type PricingComparisonFormatLabels,
  type PricingComparisonRowId,
  pricingComparisonCellVisual,
} from "@/lib/captain/auth/pricing-marketing-shared";
import { cn } from "@/lib/utils";

type PricingComparisonTableProps = {
  className?: string;
};

export function PricingComparisonTable({
  className,
}: PricingComparisonTableProps) {
  const auth = useAuthCopy();
  const pricing = auth.pricing;
  const planIds = pricing.plans.map((plan) => plan.id as MarketingSaasPlanId);

  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
        <caption className="mb-3 text-start text-base font-semibold tracking-tight text-foreground">
          {pricing.comparisonTitle}
        </caption>
        <thead>
          <tr className="border-b border-border/60">
            <th
              scope="col"
              className="py-3 pr-4 font-medium text-muted-foreground"
            >
              <span className="sr-only">{pricing.comparisonTitle}</span>
            </th>
            {pricing.plans.map((plan) => (
              <th
                key={plan.id}
                scope="col"
                className="px-3 py-3 text-center font-semibold text-foreground"
              >
                {plan.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pricing.comparisonRows.map((row) => (
            <tr key={row.id} className="border-b border-border/40">
              <th
                scope="row"
                className="max-w-[12rem] py-3 pr-4 font-medium text-foreground"
              >
                {row.label}
              </th>
              {planIds.map((planId) => (
                <ComparisonCell
                  key={`${row.id}-${planId}`}
                  planId={planId}
                  rowId={row.id as PricingComparisonRowId}
                  labels={pricing.comparisonLabels}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ComparisonCell({
  planId,
  rowId,
  labels,
}: {
  planId: MarketingSaasPlanId;
  rowId: PricingComparisonRowId;
  labels: PricingComparisonFormatLabels;
}) {
  const cell = getPricingComparisonCell(planId, rowId);
  const text = formatPricingComparisonCell(rowId, cell, labels);
  const visual = pricingComparisonCellVisual(rowId, cell);

  return (
    <td className="px-3 py-3 text-center text-muted-foreground">
      {visual === "included" ? (
        <span className="inline-flex items-center justify-center">
          <Check
            className="size-4 text-[var(--captain-gold-dim)]"
            aria-hidden
          />
          <span className="sr-only">{text}</span>
        </span>
      ) : visual === "excluded" ? (
        <span className="inline-flex items-center justify-center">
          <span className="text-muted-foreground/60" aria-hidden>
            —
          </span>
          <span className="sr-only">{text}</span>
        </span>
      ) : visual === "coming" ? (
        /* Not live yet — same matte chip as the plan card savings label */
        <span className="plan-tier-card__savings-chip">{text}</span>
      ) : visual === "limited" ? (
        <span className="inline-block max-w-full rounded-md border border-amber-950/25 bg-amber-800/10 px-1.5 py-0.5 text-center text-sm font-semibold leading-snug text-amber-950 dark:border-amber-100/35 dark:bg-amber-200/10 dark:text-amber-50">
          {text}
        </span>
      ) : (
        <span className="font-medium text-foreground">{text}</span>
      )}
    </td>
  );
}

// Bank connection row: "limited" cell is display-only (no Stripe/price impact). See #284.
