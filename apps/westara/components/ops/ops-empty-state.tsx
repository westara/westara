import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type OpsEmptyStateProps = {
  title?: string;
  message: string;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  /** Compact for sheets / table cells */
  compact?: boolean;
};

/**
 * Shared empty language for Ops — one quiet pattern across panels and tables.
 */
export function OpsEmptyState({
  title,
  message,
  icon: Icon,
  action,
  className,
  compact = false,
}: OpsEmptyStateProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex flex-col items-start",
        compact
          ? "gap-1 py-1"
          : "gap-2 rounded-lg border border-dashed border-[var(--ops-border)] bg-[var(--ops-bg)]/40 px-4 py-6",
        className,
      )}
    >
      {Icon && !compact ? (
        <Icon
          className="size-4 text-[var(--ops-muted)]"
          strokeWidth={1.75}
          aria-hidden
        />
      ) : null}
      {title ? (
        <p className="text-sm font-medium text-[var(--ops-fg)]">{title}</p>
      ) : null}
      <p
        className={cn(
          "text-[var(--ops-muted)]",
          compact ? "text-sm" : "text-sm leading-relaxed",
        )}
      >
        {message}
      </p>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
