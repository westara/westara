"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

import { OpsAiBillingPanel } from "@/components/ops/ai-billing-panel";
import { AiModelRoutingEditor } from "@/components/ops/ai-model-routing-editor";
import { OpsAiUsagePanel } from "@/components/ops/ai-usage-panel";
import { OpsAiDecisionStrip } from "@/components/ops/ops-ai-decision-strip";
import { OpsAiNowPanel } from "@/components/ops/ops-ai-now-panel";
import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { Button } from "@/components/ui/button";
import {
  fetchOpsAiIntegrationQuery,
  OPS_AI_INTEGRATION_QUERY_KEY,
} from "@/lib/ops/ai-integration-query-shared";
import {
  OPS_AI_BILLING_QUERY_KEY,
  OPS_AI_USAGE_QUERY_PREFIX,
} from "@/lib/ops/ops-ai-query-shared";
import {
  type OpsAiPageTab,
  parseOpsAiPageTab,
} from "@/lib/ops/ops-ai-tabs-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import { OPS_PLATFORM_RUNTIME_QUERY_KEY } from "@/lib/ops/platform-runtime-settings-query-shared";
import type { OpsXaiBillingReport } from "@/lib/ops/xai-billing-shared";
import { cn } from "@/lib/utils";

const TAB_OPTIONS: { id: OpsAiPageTab; label: string }[] = [
  { id: "now", label: "Now" },
  { id: "spend", label: "Spend" },
  { id: "models", label: "Models" },
];

export function OpsAiWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const tab = parseOpsAiPageTab(searchParams.get("tab"));
  const [refreshing, setRefreshing] = useState(false);

  const setTab = useCallback(
    (next: OpsAiPageTab) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "now") params.delete("tab");
      else params.set("tab", next);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([
        queryClient.fetchQuery({
          queryKey: OPS_AI_INTEGRATION_QUERY_KEY,
          queryFn: fetchOpsAiIntegrationQuery,
        }),
        queryClient.fetchQuery({
          queryKey: OPS_AI_BILLING_QUERY_KEY,
          queryFn: () =>
            fetchOpsReport<OpsXaiBillingReport>(
              "/api/ops/ai-billing?refresh=1",
            ),
        }),
        queryClient.invalidateQueries({ queryKey: OPS_AI_USAGE_QUERY_PREFIX }),
        queryClient.invalidateQueries({
          queryKey: OPS_PLATFORM_RUNTIME_QUERY_KEY,
        }),
      ]);
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <>
      <OpsPageHeader
        title="AI"
        description="Can captains use Grok, what it costs, and which model we send"
        backHref="/ops"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/ops/feedback?tab=votes"
              className="captain-focus-ring inline-flex h-8 items-center rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2.5 text-xs font-medium text-[var(--ops-fg)] hover:bg-[var(--ops-hover)]"
            >
              Grok thumbs →
            </Link>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={refreshing}
              aria-label={refreshing ? "Refreshing…" : "Refresh Grok status"}
              onClick={() => void handleRefresh()}
            >
              <RefreshCw
                className={cn("size-3.5", refreshing && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          </div>
        }
      />

      <div className="mb-5">
        <OpsPageTabs
          aria-label="AI workspace"
          tabs={TAB_OPTIONS}
          activeTab={tab}
          onTabChange={setTab}
        />
      </div>

      <div className="space-y-6">
        <OpsAiDecisionStrip />
        {tab === "now" ? (
          <OpsAiNowPanel onOpenModels={() => setTab("models")} />
        ) : null}
        {tab === "spend" ? (
          <div className="space-y-8">
            <section className="space-y-3">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-[var(--ops-fg)]">
                  xAI bill (USD)
                </h2>
                <p className="text-sm text-[var(--ops-muted)]">
                  Source of truth — top-up in the xAI console
                </p>
              </div>
              <OpsAiBillingPanel />
            </section>
            <section className="space-y-3">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-[var(--ops-fg)]">
                  Westara estimate (credits)
                </h2>
                <p className="text-sm text-[var(--ops-muted)]">
                  Our audit log, not the invoice
                </p>
              </div>
              <OpsAiUsagePanel />
            </section>
          </div>
        ) : null}
        {tab === "models" ? <OpsAiModelsPanel /> : null}
      </div>
    </>
  );
}

function OpsAiModelsPanel() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: OPS_AI_INTEGRATION_QUERY_KEY,
    queryFn: fetchOpsAiIntegrationQuery,
  });

  return (
    <AiModelRoutingEditor
      report={data}
      isLoading={isLoading}
      onSaved={(next) => {
        queryClient.setQueryData(OPS_AI_INTEGRATION_QUERY_KEY, next);
      }}
    />
  );
}
