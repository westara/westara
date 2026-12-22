"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  Landmark,
  type LucideIcon,
  Percent,
  Receipt,
  Repeat,
  Split,
} from "lucide-react";

import {
  TRANSACTION_TYPE_BADGE_MUTED,
  transactionTypeBadgeClass,
} from "@/lib/captain/core/transaction-type-badge-shared";
import { cn } from "@/lib/utils";

const TYPE_META: Record<
  string,
  { label: string; icon: LucideIcon; className: string }
> = {
  buy: {
    label: "Buy",
    icon: ArrowDownLeft,
    className: transactionTypeBadgeClass("buy"),
  },
  sell: {
    label: "Sell",
    icon: ArrowUpRight,
    className: transactionTypeBadgeClass("sell"),
  },
  dividend: {
    label: "Dividend",
    icon: Percent,
    className: transactionTypeBadgeClass("dividend"),
  },
  opening_balance: {
    label: "Opening",
    icon: Landmark,
    className: transactionTypeBadgeClass("opening_balance"),
  },
  transfer_in: {
    label: "Transfer in",
    icon: Repeat,
    className: transactionTypeBadgeClass("transfer_in"),
  },
  transfer_out: {
    label: "Transfer out",
    icon: Repeat,
    className: transactionTypeBadgeClass("transfer_out"),
  },
  stock_split: {
    label: "Stock split",
    icon: Split,
    className: transactionTypeBadgeClass("stock_split"),
  },
  fee: {
    label: "Fee",
    icon: Receipt,
    className: transactionTypeBadgeClass("fee"),
  },
  snapshot: {
    label: "Position",
    icon: Landmark,
    className: transactionTypeBadgeClass("opening_balance"),
  },
  adjustment: {
    label: "Adjustment",
    icon: Landmark,
    className: transactionTypeBadgeClass("opening_balance"),
  },
};

function formatTypeLabel(type: string) {
  return type.replace(/_/g, " ");
}

type TransactionBadgeProps = {
  type: string;
  /**
   * Localized label (e.g. logbook `typeFilterLabel`). Falls back to English
   * product terms when omitted.
   */
  label?: string;
  showIcon?: boolean;
  size?: "sm" | "md";
  /** Phone rows keep one accent: the amount. The chip stays muted. */
  tone?: "default" | "subtle";
  className?: string;
};

export function TransactionBadge({
  type,
  label,
  showIcon = true,
  size = "sm",
  tone = "default",
  className,
}: TransactionBadgeProps) {
  const meta = TYPE_META[type] ?? {
    label: formatTypeLabel(type),
    icon: Receipt,
    className: transactionTypeBadgeClass(type),
  };
  const Icon = meta.icon;
  const displayLabel = label?.trim() || meta.label;

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full border font-medium",
        !label && "capitalize",
        size === "sm"
          ? "px-2 py-0.5 text-xs sm:text-xs"
          : "px-2.5 py-1 text-xs",
        tone === "subtle" ? TRANSACTION_TYPE_BADGE_MUTED : meta.className,
        className,
      )}
    >
      {showIcon ? (
        <Icon
          className={cn("shrink-0", size === "sm" ? "size-3" : "size-3.5")}
          aria-hidden
        />
      ) : null}
      <span className="truncate">{displayLabel}</span>
    </span>
  );
}

export function transactionBadgeClassName(type: string) {
  return transactionTypeBadgeClass(type);
}
