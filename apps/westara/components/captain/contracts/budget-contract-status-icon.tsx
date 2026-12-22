"use client";

import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CirclePause,
  CircleX,
  type LucideIcon,
} from "lucide-react";

import type { ContractStatus } from "@/lib/captain/contracts/contracts-shared";
import { cn } from "@/lib/utils";

const CONTRACT_STATUS_ICONS: Record<ContractStatus, LucideIcon> = {
  active: CircleCheck,
  paused: CirclePause,
  ended: CircleMinus,
  suggested: CircleDashed,
  rejected: CircleX,
};

/** Whisper ink — scannable, not a pill. Ended stays dimmer than the rest. */
const CONTRACT_STATUS_TONE: Record<ContractStatus, string> = {
  active: "text-emerald-700/80 dark:text-emerald-400/75",
  paused: "text-amber-700/80 dark:text-amber-400/75",
  ended: "text-muted-foreground/45",
  suggested: "text-[var(--captain-gold)]",
  rejected: "text-[var(--captain-crimson)]/80",
};

export function BudgetContractStatusIcon({
  status,
  label,
  className,
}: {
  status: ContractStatus;
  label: string;
  className?: string;
}) {
  const Icon = CONTRACT_STATUS_ICONS[status];
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-6 items-center justify-center",
        CONTRACT_STATUS_TONE[status],
        className,
      )}
    >
      <Icon className="size-4" strokeWidth={1.75} aria-hidden />
    </span>
  );
}
