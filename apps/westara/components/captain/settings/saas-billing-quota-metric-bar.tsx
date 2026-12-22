"use client";

import { CaptainProgress } from "@/components/captain/captain-progress";
import { usagePercent } from "@/components/captain/settings/saas-billing-panel-shared";
import { isUnlimitedQuota } from "@/lib/entitlements/catalog-shared";

type QuotaMetricBarProps = {
  label: string;
  used: number;
  limit: number;
  usageLabel: string;
  unlimitedLabel: string;
  unlimitedSrLabel: string;
  /** Optional caption (AI: remaining + reset date, Family shared pool). */
  note?: string | null;
};

export function QuotaMetricBar({
  label,
  used,
  limit,
  usageLabel,
  unlimitedLabel,
  unlimitedSrLabel,
  note,
}: QuotaMetricBarProps) {
  const unlimited = isUnlimitedQuota(limit);
  const pct = usagePercent(used, limit);

  return (
    <div className="space-y-1.5">
      <div className="flex min-w-0 items-center justify-between gap-3 text-base sm:text-sm">
        <span className="font-medium text-foreground">{label}</span>
        <span className="shrink-0 font-mono text-base tabular-nums text-muted-foreground sm:text-sm">
          {unlimited ? (
            <>
              {used}
              <span className="sr-only"> {unlimitedSrLabel}</span>
              <span aria-hidden> / {unlimitedLabel}</span>
            </>
          ) : (
            <>
              {used} / {limit}
            </>
          )}
        </span>
      </div>
      {unlimited || limit <= 0 ? null : (
        <CaptainProgress
          variant="quota"
          value={pct}
          indicatorClassName={
            pct >= 90 ? "bg-amber-500" : "bg-[var(--captain-gold)]"
          }
          aria-label={`${label}: ${usageLabel}`}
        />
      )}
      {note ? (
        <p className="captain-type-meta text-muted-foreground">{note}</p>
      ) : null}
    </div>
  );
}
