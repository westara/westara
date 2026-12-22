import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Neutral metric chip — counts, model ids, labels. Not a health badge.
 * Health, config, and workflow state use {@link StatusPill}.
 */
export function OpsMetricChip({
  children,
  className,
  title,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex items-center rounded-md border border-[var(--ops-border)] px-2 py-0.5 text-xs text-[var(--ops-muted)]",
        className,
      )}
    >
      {children}
    </span>
  );
}
