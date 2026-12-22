"use client";

import { useReportsCopy } from "@/hooks/use-reports-copy";
import type { ReportsNavTabId } from "@/lib/captain/reports/reports-nav-shared";
import { cn } from "@/lib/utils";

type ReportsScopeNoteProps = {
  /** Which report this note explains. */
  reportId: Extract<ReportsNavTabId, "realized" | "closed">;
  className?: string;
};

/**
 * Calm one-line scope so Realized (sells) vs Closed (fully sold) is obvious
 * without expanding the info tip.
 */
export function ReportsScopeNote({
  reportId,
  className,
}: ReportsScopeNoteProps) {
  const copy = useReportsCopy();
  const scope =
    reportId === "realized" ? copy.realized.scope : copy.closed.scope;

  return (
    <p
      className={cn(
        // Full header width — avoid max-w-2xl so the one-line scope rarely wraps.
        "mt-1.5 text-sm leading-snug text-muted-foreground",
        className,
      )}
    >
      {scope}
    </p>
  );
}
