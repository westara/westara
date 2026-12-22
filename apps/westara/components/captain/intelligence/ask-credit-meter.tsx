"use client";

import { useEffect, useState } from "react";

import { GrokMonthlyUsageMeter } from "@/components/captain/intelligence/grok-monthly-usage-meter";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useGrokHubCopy } from "@/hooks/use-grok-hub-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { AiMonthlyUsageStatus } from "@/lib/captain/ai/ai-monthly-credits-shared";

/** Settings meter, loaded for the open Ask sheet. */
export function AskCreditMeter({ open }: { open: boolean }) {
  const copy = useGrokHubCopy();
  const formatLocale = useFormatLocale();
  const [monthly, setMonthly] = useState<AiMonthlyUsageStatus | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void captainFetchJson<{ status?: { monthly?: AiMonthlyUsageStatus } }>(
      "/api/settings/integrations/xai",
    )
      .then((data) => {
        if (cancelled) return;
        const next = data.status?.monthly;
        setMonthly(next && next.limit > 0 ? next : null);
      })
      .catch(() => {
        if (!cancelled) setMonthly(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!monthly) return null;
  return (
    <div className="px-4 pb-3">
      <GrokMonthlyUsageMeter
        monthly={monthly}
        usage={copy.usage}
        formatLocale={formatLocale}
      />
    </div>
  );
}
