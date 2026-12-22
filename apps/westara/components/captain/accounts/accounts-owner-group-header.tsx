"use client";

import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { cn } from "@/lib/utils";

type AccountsOwnerGroupHeaderProps = {
  title: string;
  count: number;
  amount: string;
  namedOwner?: boolean;
  className?: string;
  countLabel?: string;
};

export function AccountsOwnerGroupHeader({
  title,
  count,
  amount,
  namedOwner = false,
  className,
  countLabel,
}: AccountsOwnerGroupHeaderProps) {
  const copy = useAccountsCopy();
  return (
    <div
      className={cn(
        "accounts-owner-group-header flex flex-nowrap items-baseline justify-between gap-x-3",
        className,
      )}
    >
      <h2
        className={cn(
          "min-w-0 truncate text-base font-semibold leading-6 tracking-tight",
          namedOwner ? "text-[var(--captain-gold-dim)]" : "text-foreground",
        )}
      >
        {title}
      </h2>
      <span className="accounts-owner-group-header__meta flex shrink-0 items-baseline gap-2 whitespace-nowrap">
        <span className="accounts-owner-group-header__count captain-type-meta text-muted-foreground">
          {countLabel ?? copy.table.ownerGroupCount(count)}
        </span>
        <span
          className={cn(
            "accounts-owner-group-header__amount font-mono text-base font-medium tabular-nums",
            namedOwner
              ? "text-[var(--captain-gold-dim)]"
              : "text-muted-foreground",
          )}
        >
          {amount === "—" ? amount : <FormattedAmount text={amount} />}
        </span>
      </span>
    </div>
  );
}
