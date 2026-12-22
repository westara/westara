"use client";

import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import type { AccountSourceCounts } from "@/lib/captain/accounts/accounts-source-shared";
import { cn } from "@/lib/utils";

export type AccountsSummaryStats = {
  /** Broker/wallet account count (page inventory). */
  accounts: number;
  /** Set only when the list mixes connected and manual rows. */
  sourceSplit?: AccountSourceCounts | null;
  positions: number;
  events: number;
  totalValue: number;
  cashValue: number;
  btcValue: number;
  equitiesValue: number;
  /** Distinct cash ISO codes from cash accounts (smart Cash / EUR labels). */
  cashCurrencies?: string[];
};

/** Phone inventory chrome — source whisper only. Mix lives on Übersicht. */
export function AccountsInventoryGlance({
  stats,
  className,
}: {
  stats: AccountsSummaryStats;
  className?: string;
}) {
  const copy = useAccountsCopy();
  const sourceSplitHint = stats.sourceSplit
    ? copy.summary.sourceSplit(
        stats.sourceSplit.connected,
        stats.sourceSplit.manual,
      )
    : null;
  if (!sourceSplitHint) return null;

  return (
    <div
      className={cn("accounts-chapter-glance", className)}
      data-testid="accounts-inventory-glance"
    >
      <p className="captain-type-meta text-muted-foreground">
        {sourceSplitHint}
      </p>
    </div>
  );
}
