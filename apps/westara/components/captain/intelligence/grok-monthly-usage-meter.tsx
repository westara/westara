"use client";

import { CaptainProgress } from "@/components/captain/captain-progress";
import type { GrokHubCopy } from "@/hooks/use-grok-hub-copy";
import { aiCreditMeterNote } from "@/lib/captain/ai/ai-credit-meter-shared";
import {
  type AiMonthlyUsageStatus,
  formatAiCreditsResetDate,
} from "@/lib/captain/ai/ai-monthly-credits-shared";

/** Monthly KI credits — Solo per person, Family shared pool (all members see it). */
export function GrokMonthlyUsageMeter({
  monthly,
  usage,
  formatLocale,
}: {
  monthly: AiMonthlyUsageStatus;
  usage: GrokHubCopy["usage"];
  formatLocale: string;
}) {
  const { used, limit } = monthly;
  const remaining = monthly.remaining ?? 0;
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const noteKind = aiCreditMeterNote({ used, limit, remaining });
  const note =
    noteKind === "100"
      ? usage.note100
      : noteKind === "80"
        ? usage.note80
        : null;
  const tone =
    pct >= 90
      ? "bg-amber-500"
      : pct >= 70
        ? "bg-amber-500/80"
        : "bg-[var(--captain-gold)]";

  return (
    <div className="space-y-2" data-testid="grok-monthly-usage">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-foreground">
          {monthly.scope === "household"
            ? usage.monthlyQuotaHousehold
            : usage.monthlyQuota}
        </span>
        <span className="font-mono text-xs text-muted-foreground">
          {usage.monthlyUsedOfLimit(used, limit, remaining)}
        </span>
      </div>
      <CaptainProgress
        variant="quota"
        value={pct}
        indicatorClassName={tone}
        aria-label={usage.monthlyProgressAria(used, limit)}
      />
      <p className="captain-type-meta text-muted-foreground">
        {usage.monthlyResetsOn(
          formatAiCreditsResetDate(monthly.resetsAt, formatLocale),
        )}
      </p>
      {note ? (
        <p className="text-sm text-pretty text-foreground">{note}</p>
      ) : null}
    </div>
  );
}
