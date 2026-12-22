"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { useState } from "react";

import {
  NeonBranchesCard,
  NeonComputeCard,
  NeonComputeEditSheet,
  NeonDecisionStrip,
  NeonMonthCard,
  NeonRuntimeCard,
  NeonWakeCard,
  NeonWiringFooter,
} from "@/components/ops/neon-ops-panel-parts";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { NeonOpsEndpointView } from "@/lib/ops/neon-inventory-shared";
import {
  mergeNeonPostureKeepingRuntime,
  type NeonOpsPostureReport,
} from "@/lib/ops/neon-ops-shared";
import { fetchOpsJson, fetchOpsReport } from "@/lib/ops/ops-query-shared";
import { cn } from "@/lib/utils";

const QUERY_KEY = ["ops-neon-posture"] as const;

export function OpsNeonPanel() {
  const queryClient = useQueryClient();
  const [editEndpoint, setEditEndpoint] = useState<NeonOpsEndpointView | null>(
    null,
  );
  const { data, isLoading, error, isFetching, refetch, isRefetching } =
    useQuery({
      queryKey: QUERY_KEY,
      queryFn: () =>
        fetchOpsReport<NeonOpsPostureReport>("/api/ops/neon-posture?runtime=0"),
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      refetchInterval: false,
    });

  const refreshCost = useMutation({
    mutationFn: () =>
      fetchOpsReport<NeonOpsPostureReport>("/api/ops/neon-posture?runtime=0"),
    onSuccess: (payload) => {
      queryClient.setQueryData(
        QUERY_KEY,
        (old: { report: NeonOpsPostureReport } | undefined) => ({
          report: mergeNeonPostureKeepingRuntime(old?.report, payload.report),
        }),
      );
    },
    onError: (err: Error) => {
      toast.error("Could not refresh cost", { description: err.message });
    },
  });

  const pingRuntime = useMutation({
    mutationFn: () =>
      fetchOpsReport<NeonOpsPostureReport>("/api/ops/neon-posture"),
    onSuccess: (payload) => {
      queryClient.setQueryData(QUERY_KEY, payload);
    },
    onError: (err: Error) => {
      toast.error("Ping failed", { description: err.message });
    },
  });

  const resize = useMutation({
    mutationFn: async (input: {
      endpointId: string;
      minCu: number;
      maxCu: number;
      suspendTimeoutSeconds: number;
    }) =>
      fetchOpsJson<{ ok: boolean; auditWarning?: string }>(
        "/api/ops/neon-compute",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      ),
    onSuccess: async (result) => {
      if (result.auditWarning) {
        toast.success("Compute updated — endpoint restarted", {
          description: result.auditWarning,
        });
      } else {
        toast.success("Compute updated — endpoint restarted");
      }
      setEditEndpoint(null);
      const payload = await fetchOpsReport<NeonOpsPostureReport>(
        "/api/ops/neon-posture?runtime=0",
      );
      queryClient.setQueryData(
        QUERY_KEY,
        (old: { report: NeonOpsPostureReport } | undefined) => ({
          report: mergeNeonPostureKeepingRuntime(old?.report, payload.report),
        }),
      );
    },
    onError: (err: Error) => {
      toast.error("Could not update compute", { description: err.message });
    },
  });

  const report = data?.report;
  const busy =
    isFetching ||
    refreshCost.isPending ||
    pingRuntime.isPending ||
    resize.isPending;

  return (
    <div className="space-y-5">
      <OpsPageHeader
        title="Database"
        description="Cost, compute cap, and what keeps it awake. Refresh does not ping Postgres."
        backHref="/ops"
        actions={
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={busy}
            aria-label={
              refreshCost.isPending ? "Refreshing…" : "Refresh cost and config"
            }
            onClick={() => refreshCost.mutate()}
          >
            <RefreshCw
              className={cn("size-3.5", refreshCost.isPending && "ops-spin")}
              aria-hidden
            />
            Refresh cost
          </Button>
        }
      />

      {isLoading ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading Database posture…</span>
          <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {error ? (
        <OpsErrorCard
          title="Could not load Database posture"
          message={error.message}
          onRetry={() => void refetch()}
          retrying={isRefetching}
        />
      ) : null}

      {report ? (
        <>
          <NeonDecisionStrip report={report} />

          <div className="grid gap-4 lg:grid-cols-2">
            <NeonRuntimeCard
              report={report}
              onPing={() => pingRuntime.mutate()}
              pinging={pingRuntime.isPending}
            />
            <NeonComputeCard
              inventory={report.inventory}
              endpointHref={report.deepLinks.endpoint}
              onEdit={setEditEndpoint}
            />
          </div>

          {report.cost ? (
            <NeonMonthCard cost={report.cost} />
          ) : (
            <p className="text-sm text-[var(--ops-muted)]">
              No month-to-date cost on this load.
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <NeonWakeCard report={report} wake={report.wake} />
            <NeonBranchesCard
              inventory={report.inventory}
              projectHref={report.deepLinks.neonConsole}
            />
          </div>

          <NeonWiringFooter report={report} />

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <a
              href={report.deepLinks.billing}
              target="_blank"
              rel="noopener noreferrer"
              className="captain-focus-ring inline-flex min-h-9 items-center font-medium underline-offset-2 hover:underline"
            >
              Billing
            </a>
            <a
              href="/ops/market-data"
              className="captain-focus-ring inline-flex min-h-9 items-center font-medium underline-offset-2 hover:underline"
            >
              Market data
            </a>
          </div>
        </>
      ) : null}

      <NeonComputeEditSheet
        key={editEndpoint?.id ?? "closed"}
        open={editEndpoint != null}
        onOpenChange={(open) => {
          if (!open) setEditEndpoint(null);
        }}
        endpoint={editEndpoint}
        busy={resize.isPending}
        onConfirm={(input) => {
          if (!editEndpoint) return;
          resize.mutate({
            endpointId: editEndpoint.id,
            ...input,
          });
        }}
      />
    </div>
  );
}
