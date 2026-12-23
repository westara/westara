"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

import { OpsEtoroConnectPlatformPanel } from "@/components/ops/etoro-connect-platform-panel";
import { OpsOpenBankingPlatformPanel } from "@/components/ops/open-banking-platform-panel";
import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsMcpPanel } from "@/components/ops/ops-mcp-panel";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { HealthStatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  fetchOpsEtoroConnectQuery,
  OPS_ETORO_CONNECT_QUERY_KEY,
} from "@/lib/ops/etoro-connect-query-shared";
import type { OpsLiveConnectEffective } from "@/lib/ops/live-connect-ops-shared";
import {
  buildOpsConnectDecision,
  type OpsConnectTip,
} from "@/lib/ops/ops-connect-shared";
import {
  type OpsConnectPageTab,
  parseOpsConnectPageTab,
} from "@/lib/ops/ops-connect-tabs-shared";
import {
  fetchOpsOpenBankingQuery,
  OPS_OPEN_BANKING_QUERY_KEY,
} from "@/lib/ops/ops-open-banking-query-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { OPS_PLATFORM_RUNTIME_QUERY_KEY } from "@/lib/ops/platform-runtime-settings-query-shared";
import type { PlatformRuntimeSettings } from "@/lib/ops/platform-runtime-settings-shared";
import { cn } from "@/lib/utils";

function ConnectStatus({
  findings,
  status,
  detail,
}: {
  findings: OpsConnectTip[];
  status: "ok" | "warn" | "error";
  detail: string;
}) {
  return (
    <section
      aria-label="Banks and brokers status"
      className={cn(
        "mb-5 rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5",
        status === "ok" && "border-[var(--ops-border)]",
        status === "warn" && "border-amber-500/35 dark:border-amber-500/30",
        status === "error" && "border-red-500/35 dark:border-red-500/30",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <HealthStatusPill status={status} detail={detail} />
        {status === "ok" && findings.length === 0 ? (
          <p className="text-sm text-[var(--ops-muted)]">No action</p>
        ) : null}
      </div>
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
              {tip.href ? (
                <Link
                  href={tip.href}
                  className="captain-focus-ring mt-1 inline-flex min-h-9 items-center text-sm font-medium underline-offset-2 hover:underline"
                >
                  {tip.cta ?? "Open"}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

type RuntimePayload = {
  settings: PlatformRuntimeSettings;
  effective: {
    connectors: OpsLiveConnectEffective[];
  };
};

export function OpsConnectPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tab = parseOpsConnectPageTab(searchParams.get("tab"));
  const qc = useQueryClient();

  const setTab = useCallback(
    (next: OpsConnectPageTab) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "banks") params.delete("tab");
      else params.set("tab", next);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const bankingQuery = useQuery({
    queryKey: OPS_OPEN_BANKING_QUERY_KEY,
    queryFn: fetchOpsOpenBankingQuery,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const etoroQuery = useQuery({
    queryKey: OPS_ETORO_CONNECT_QUERY_KEY,
    queryFn: fetchOpsEtoroConnectQuery,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const runtimeQuery = useQuery({
    queryKey: OPS_PLATFORM_RUNTIME_QUERY_KEY,
    queryFn: () =>
      fetchOpsJson<RuntimePayload>("/api/ops/platform-runtime-settings"),
  });

  const isFetching = bankingQuery.isFetching || etoroQuery.isFetching;
  const isLoading = bankingQuery.isLoading || etoroQuery.isLoading;
  const error = bankingQuery.error ?? etoroQuery.error;

  const decision = buildOpsConnectDecision({
    banking: bankingQuery.data?.openBanking ?? null,
    etoro: etoroQuery.data?.report ?? null,
    aisCronJob: bankingQuery.data?.aisCronJob ?? null,
    connectors: runtimeQuery.data?.effective.connectors ?? null,
  });
  const findings = decision.tips.filter((tip) => tip.severity !== "info");

  async function refreshAll() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: OPS_OPEN_BANKING_QUERY_KEY }),
      qc.invalidateQueries({ queryKey: OPS_ETORO_CONNECT_QUERY_KEY }),
      qc.invalidateQueries({ queryKey: OPS_PLATFORM_RUNTIME_QUERY_KEY }),
      qc.invalidateQueries({ queryKey: ["ops", "mcp-integration"] }),
    ]);
  }

  return (
    <>
      <OpsPageHeader
        title="Banks & brokers"
        description="Open Banking on Banks. eToro, WealthAPI, and IBKR on Brokers. Captains connect on Accounts."
        backHref="/ops"
        actions={
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={isFetching}
            aria-label={
              isFetching ? "Refreshing…" : "Refresh banks and brokers"
            }
            onClick={() => void refreshAll()}
          >
            <RefreshCw
              className={cn("size-3.5", isFetching && "ops-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        }
      />

      <div className="mb-5">
        <OpsPageTabs
          aria-label="Connectors"
          tabs={[
            { id: "banks", label: "Banks" },
            { id: "brokers", label: "Brokers" },
            { id: "ai", label: "AI clients" },
          ]}
          activeTab={tab}
          onTabChange={setTab}
        />
      </div>

      {tab === "ai" ? <OpsMcpPanel hideChrome /> : null}

      {tab !== "ai" ? (
        <>
          {isLoading ? (
            <div className="space-y-4" role="status" aria-busy="true">
              <span className="sr-only">Loading banks and brokers…</span>
              <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
              <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
            </div>
          ) : null}

          {error ? (
            <div className="mb-5">
              <OpsErrorCard
                title="Could not load banks and brokers"
                message={
                  error instanceof Error ? error.message : "Unknown error"
                }
                onRetry={() => void refreshAll()}
                retrying={isFetching}
              />
            </div>
          ) : null}

          {!isLoading ? (
            <ConnectStatus
              findings={findings}
              status={decision.status}
              detail={decision.detail}
            />
          ) : null}

          {tab === "banks" ? (
            <OpsOpenBankingPlatformPanel hideChrome />
          ) : (
            <OpsEtoroConnectPlatformPanel hideChrome />
          )}
        </>
      ) : null}
    </>
  );
}
