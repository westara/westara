"use client";

import { useQuery } from "@tanstack/react-query";

import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { HealthStatusPill } from "@/components/ops/status-pill";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fetchOpsAiIntegrationQuery,
  OPS_AI_INTEGRATION_QUERY_KEY,
} from "@/lib/ops/ai-integration-query-shared";
import {
  buildOpsAiTips,
  formatOpsAiHeadline,
  opsAiStripStatus,
} from "@/lib/ops/ops-ai-decision-shared";
import { OPS_AI_BILLING_QUERY_KEY } from "@/lib/ops/ops-ai-query-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import type { OpsXaiBillingReport } from "@/lib/ops/xai-billing-shared";
import { cn } from "@/lib/utils";

export function OpsAiDecisionStrip() {
  const integrationQuery = useQuery({
    queryKey: OPS_AI_INTEGRATION_QUERY_KEY,
    queryFn: fetchOpsAiIntegrationQuery,
  });
  const billingQuery = useQuery({
    queryKey: OPS_AI_BILLING_QUERY_KEY,
    queryFn: () => fetchOpsReport<OpsXaiBillingReport>("/api/ops/ai-billing"),
    staleTime: 45_000,
  });

  if (integrationQuery.isPending || billingQuery.isPending) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">Loading Grok status…</span>
        <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
      </div>
    );
  }

  const integrationFailed = integrationQuery.isError;
  const billingFailed = billingQuery.isError;
  const integration = integrationQuery.data ?? null;
  const billing = billingQuery.data?.report ?? null;

  const tips = buildOpsAiTips({
    integration,
    billing,
    billingFetchFailed: billingFailed,
    integrationFetchFailed: integrationFailed,
  });
  const findings = tips.filter((tip) => tip.severity !== "info");
  const status = opsAiStripStatus({ tips });
  const headline = formatOpsAiHeadline({ integration, billing });
  const fetchError =
    (integrationFailed ? integrationQuery.error : null) ??
    (billingFailed ? billingQuery.error : null);

  return (
    <>
      {fetchError ? (
        <OpsErrorCard
          title="Could not load Grok status"
          message={
            fetchError instanceof Error ? fetchError.message : "Unknown error"
          }
          onRetry={() => {
            if (integrationFailed) void integrationQuery.refetch();
            if (billingFailed) void billingQuery.refetch();
          }}
          retrying={integrationQuery.isFetching || billingQuery.isFetching}
        />
      ) : null}
      <section
        aria-label="AI status"
        className={cn(
          "rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5",
          status === "ok" && "border-[var(--ops-border)]",
          status === "warn" && "border-amber-500/35 dark:border-amber-500/30",
          status === "error" && "border-red-500/35 dark:border-red-500/30",
        )}
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <HealthStatusPill status={status} />
          {status === "ok" && findings.length === 0 ? (
            <p className="text-sm text-[var(--ops-muted)]">No action</p>
          ) : null}
        </div>
        {headline !== "Grok status" ? (
          <p className="mt-2 text-sm text-[var(--ops-muted)]">{headline}</p>
        ) : null}
        {findings.length > 0 ? (
          <ul className="m-0 mt-3 list-none divide-y divide-[var(--ops-border)] border-t border-[var(--ops-border)] p-0">
            {findings.map((tip) => (
              <li key={tip.id} className="py-3 last:pb-0">
                <p className="text-sm font-medium text-[var(--ops-fg)]">
                  {tip.title}
                </p>
                <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
                  {tip.detail}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </>
  );
}
