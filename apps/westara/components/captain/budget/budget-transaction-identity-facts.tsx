"use client";

import { Link2 } from "lucide-react";
import type { ReactNode } from "react";

import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { captainStatusIconClass } from "@/lib/captain/core/status-pill-shared";
import { cn } from "@/lib/utils";

type BudgetTransactionIdentityFactsProps = {
  amountText: string;
  /** Absolute euros. Zero stays muted; expenses are crimson, income gold. */
  magnitude: number;
  flow: BudgetFlow;
  dateText: string;
  accountLabel: string;
  connectedAria?: string | null;
  /** Replaces the Konto line (e.g. the Konto picker of an imported booking). */
  accountSlot?: ReactNode;
};

export function BudgetTransactionIdentityFacts({
  amountText,
  magnitude,
  flow,
  dateText,
  accountLabel,
  connectedAria,
  accountSlot,
}: BudgetTransactionIdentityFactsProps) {
  return (
    <div data-testid="budget-tx-identity-amount">
      <div className="flex items-baseline justify-between gap-4">
        <FormattedDate text={dateText} className="text-base text-foreground" />
        <FormattedAmount
          text={amountText}
          className={cn(
            "shrink-0 text-xl font-semibold",
            magnitude === 0
              ? "text-muted-foreground"
              : flow === "income"
                ? "text-[var(--captain-gold)]"
                : "text-[var(--captain-crimson)]",
          )}
        />
      </div>
      {accountSlot ? (
        <div className="mt-3">{accountSlot}</div>
      ) : accountLabel ? (
        <p className="m-0 mt-1 captain-type-meta break-words text-muted-foreground">
          {connectedAria ? (
            <span
              role="img"
              aria-label={connectedAria}
              title={connectedAria}
              className={cn(
                "mr-1.5 inline-block size-[1em] align-[-0.125em]",
                captainStatusIconClass("ok"),
              )}
            >
              <Link2 className="block size-full" aria-hidden />
            </span>
          ) : null}
          {accountLabel}
        </p>
      ) : null}
    </div>
  );
}
