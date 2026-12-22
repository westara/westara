"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Radar, RefreshCw } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback } from "react";

import {
  OPS_BILLING_INTEGRATION_QUERY_KEY,
  OpsBillingIntegrationPanel,
  useBillingIntegrationReport,
} from "@/components/ops/billing-integration-panel";
import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsPlatformRuntimeSettingsPanel } from "@/components/ops/platform-runtime-settings-panel";
import { HealthStatusPill, StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/lib/captain/toast/captain-toast";
import type {
  OpsBillingIntegrationReport,
  OpsBtcpayIntegrationSlice,
} from "@/lib/ops/billing-integration-shared";
import {
  buildBtcpayOpsTips,
  buildStripeOpsTips,
} from "@/lib/ops/billing-integration-shared";
import {
  bitcoinTlsVerifyPosture,
  fetchOpsInfraHealthQuery,
  OPS_INFRA_HEALTH_QUERY_KEY,
  type OpsInfraHealthReport,
  type OpsInfraPageTab,
  type OpsInfraProbeStatus,
  type OpsInfraTargetResult,
  opsInfraProbeStatusLabel,
  parseOpsInfraPageTab,
} from "@/lib/ops/infra-health-shared";
import { OPS_COCKPIT_QUERY_KEY } from "@/lib/ops/ops-cockpit-query-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { opsInfraProbePillKey } from "@/lib/ops/ops-status-tone";
import { formatOpsRelative, formatOpsWhen } from "@/lib/ops/ops-time-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";
import { cn } from "@/lib/utils";

const RAIL_TAB_OPTIONS: {
  id: OpsInfraPageTab;
  label: string;
}[] = [
  { id: "stripe", label: "Stripe" },
  { id: "bitcoin", label: "Bitcoin" },
];

function probeStatusVisual(status: OpsInfraProbeStatus) {
  return (
    <StatusPill
      status={opsInfraProbePillKey(status)}
      label={opsInfraProbeStatusLabel(status)}
    />
  );
}

function TargetRow({ row }: { row: OpsInfraTargetResult }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between",
        row.status === "error" && "bg-red-500/[0.04]",
        row.status === "warn" && "bg-amber-500/[0.04]",
      )}
    >
      <div className="min-w-0 space-y-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="text-sm font-medium text-[var(--ops-fg)]">
            {row.label}
          </p>
          {probeStatusVisual(row.status)}
          {row.displayHost ? (
            <span className="font-mono text-sm text-[var(--ops-muted)]">
              {row.displayHost}
            </span>
          ) : null}
        </div>
        <p className="text-sm text-[var(--ops-muted)]">{row.detail}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3 text-sm tabular-nums text-[var(--ops-muted)]">
        {row.latencyMs != null ? (
          <span className="font-medium text-[var(--ops-fg)]">
            {row.latencyMs} ms
          </span>
        ) : null}
        <span
          title={
            row.lastCheckedAt ? formatOpsWhen(row.lastCheckedAt) : undefined
          }
        >
          {row.lastCheckedAt
            ? formatOpsRelative(row.lastCheckedAt)
            : "Not checked"}
        </span>
      </div>
    </div>
  );
}

function TargetsCard({ report }: { report: OpsInfraHealthReport }) {
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Reachability</CardTitle>
        <CardDescription>
          Hosts from server env. Unset targets stay skipped. Probe limited to
          4/min.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="divide-y divide-[var(--ops-border)] rounded-lg border border-[var(--ops-border)]">
          {report.targets.map((row) => (
            <TargetRow key={row.id} row={row} />
          ))}
        </div>
        <details className="rounded-md border border-[var(--ops-border)] px-3 py-2.5">
          <summary className="captain-focus-ring cursor-pointer rounded-sm text-sm font-medium text-[var(--ops-fg)]">
            Which env each host uses
          </summary>
          <ul className="mt-2.5 list-disc space-y-1 pl-4 text-sm leading-relaxed text-[var(--ops-muted)]">
            <li>
              BTCPay uses <code className="font-mono text-sm">BTCPAY_URL</code>{" "}
              (prefer <code className="font-mono text-sm">/api/v1/health</code>
              ).
            </li>
            <li>
              StartTunnel:{" "}
              <code className="font-mono text-sm">
                OPS_INFRA_STARTTUNNEL_URL
              </code>
              .
            </li>
            <li>
              Electrs:{" "}
              <code className="font-mono text-sm">OPS_INFRA_ELECTRS_HOST</code>{" "}
              plus port (default 50002, TLS).
            </li>
            <li>
              These probes do not change public{" "}
              <code className="font-mono text-sm">GET /api/health</code> or
              UptimeRobot on{" "}
              <code className="font-mono text-sm">GET /api/health/live</code>.
            </li>
          </ul>
        </details>
      </CardContent>
    </Card>
  );
}

function OpsInfraPanelInner() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const railTab = parseOpsInfraPageTab(searchParams.get("tab"));

  const setRailTab = useCallback(
    (next: OpsInfraPageTab) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "stripe") params.delete("tab");
      else params.set("tab", next);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_INFRA_HEALTH_QUERY_KEY,
    queryFn: fetchOpsInfraHealthQuery,
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });

  const probeMutation = useMutation({
    mutationFn: () =>
      fetchOpsJson<{ report: OpsInfraHealthReport }>(
        "/api/ops/infra-health/probe",
        { method: "POST" },
      ),
    onSuccess: (payload) => {
      queryClient.setQueryData(OPS_INFRA_HEALTH_QUERY_KEY, payload);
      void queryClient.invalidateQueries({ queryKey: OPS_COCKPIT_QUERY_KEY });
      const status = payload.report.status;
      if (status === "ok") {
        toast.message("Payment infra probe complete");
      } else if (status === "warn") {
        toast.message("Payment infra degraded");
      } else {
        toast.message("Payment infra probe found failures");
      }
    },
    onError: (err: Error) => {
      toast.message(err.message || "Probe failed");
    },
  });

  const billing = useBillingIntegrationReport();
  const report = data?.report;
  const wiring = billing.data?.report;
  const probing = probeMutation.isPending;
  const refreshing = isFetching || billing.isFetching;

  async function refreshAll() {
    await Promise.all([
      refetch(),
      queryClient.invalidateQueries({
        queryKey: OPS_BILLING_INTEGRATION_QUERY_KEY,
      }),
    ]);
  }

  return (
    <>
      <OpsPageHeader
        title="Payment infra"
        description="Stripe and Bitcoin checkout. Secrets stay in Vercel."
        backHref="/ops"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={refreshing || probing}
              aria-label={refreshing ? "Refreshing…" : "Refresh payment infra"}
              onClick={() => void refreshAll()}
            >
              <RefreshCw
                className={cn("size-3.5", refreshing && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
            {railTab === "bitcoin" ? (
              <Button
                size="sm"
                className="gap-1.5"
                disabled={probing || isFetching}
                aria-label={probing ? "Probing…" : "Run live probes"}
                onClick={() => probeMutation.mutate()}
              >
                <Radar
                  className={cn("size-3.5", probing && "ops-spin")}
                  aria-hidden
                />
                Probe
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="space-y-5">
        <OpsPageTabs
          aria-label="Payment rail"
          activeTab={railTab}
          onTabChange={setRailTab}
          tabs={RAIL_TAB_OPTIONS}
        />

        {railTab === "stripe" ? (
          <div className="space-y-5">
            <StripeStatus
              report={wiring}
              pending={billing.isPending}
              error={billing.error}
              fetching={billing.isFetching}
              onRetry={() => void billing.refetch()}
            />
            <OpsPlatformRuntimeSettingsPanel section="billingStripe" />
            <OpsBillingIntegrationPanel section="stripe" report={wiring} />
          </div>
        ) : (
          <div className="space-y-5">
            {isLoading ? (
              <div role="status" aria-busy="true">
                <span className="sr-only">Loading host probes…</span>
                <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
              </div>
            ) : null}
            {error ? (
              <OpsErrorCard
                title="Could not load host probes"
                message={error.message}
                onRetry={() => void refreshAll()}
                retrying={refreshing}
              />
            ) : null}
            {report ? (
              <BitcoinStatus report={report} btcpay={wiring?.btcpay} />
            ) : null}
            {report ? <TargetsCard report={report} /> : null}
            <OpsPlatformRuntimeSettingsPanel section="billingBtcpay" />
            {billing.isError ? (
              <OpsErrorCard
                title="Could not load BTCPay wiring"
                message={
                  billing.error instanceof Error
                    ? billing.error.message
                    : "Unknown error"
                }
                onRetry={() => void billing.refetch()}
                retrying={billing.isFetching}
              />
            ) : (
              <OpsBillingIntegrationPanel section="btcpay" report={wiring} />
            )}
          </div>
        )}
      </div>
    </>
  );
}

function RailStatus({
  status,
  detail,
  findings,
  quiet,
}: {
  status: OpsHealthStatus;
  detail?: string;
  findings: { id: string; title: string; detail: string }[];
  quiet: boolean;
}) {
  return (
    <section
      aria-label="Payment infra status"
      className={cn(
        "rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5",
        status === "ok" && "border-[var(--ops-border)]",
        status === "warn" && "border-amber-500/35 dark:border-amber-500/30",
        status === "error" && "border-red-500/35 dark:border-red-500/30",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <HealthStatusPill status={status} detail={detail} />
        {quiet ? (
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
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function StripeStatus({
  report,
  pending,
  error,
  fetching,
  onRetry,
}: {
  report: OpsBillingIntegrationReport | undefined;
  pending: boolean;
  error: unknown;
  fetching: boolean;
  onRetry: () => void;
}) {
  if (pending) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">Loading Stripe wiring…</span>
        <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
      </div>
    );
  }
  if (error) {
    return (
      <OpsErrorCard
        title="Could not load Stripe wiring"
        message={error instanceof Error ? error.message : "Unknown error"}
        onRetry={onRetry}
        retrying={fetching}
      />
    );
  }
  if (!report) return null;
  const findings = buildStripeOpsTips(report).filter(
    (tip) => tip.severity !== "info",
  );
  const status: OpsHealthStatus = findings.some(
    (tip) => tip.severity === "action",
  )
    ? "error"
    : findings.length > 0
      ? "warn"
      : "ok";
  return (
    <RailStatus
      status={status}
      detail={
        status === "ok" && !report.subscriptionsEnabled
          ? "subscriptions standby"
          : undefined
      }
      findings={findings}
      quiet={status === "ok" && findings.length === 0}
    />
  );
}

function worstHealth(
  left: OpsHealthStatus,
  right: OpsHealthStatus,
): OpsHealthStatus {
  if (left === "error" || right === "error") return "error";
  if (left === "warn" || right === "warn") return "warn";
  return "ok";
}

function BitcoinStatus({
  report,
  btcpay,
}: {
  report: OpsInfraHealthReport;
  btcpay: OpsBtcpayIntegrationSlice | undefined;
}) {
  const configTips = btcpay ? buildBtcpayOpsTips(btcpay) : [];
  const tls = bitcoinTlsVerifyPosture({
    tlsInsecure: report.tlsInsecure,
    nodeEnv: process.env.NODE_ENV,
  });
  const findings = [
    ...configTips.filter((tip) => tip.severity === "action"),
    ...(tls.finding ? [tls.finding] : []),
    ...configTips.filter((tip) => tip.severity !== "action"),
  ];
  const hostStatus: OpsHealthStatus =
    tls.elevatesHost && report.status === "ok" ? "warn" : report.status;
  const configStatus: OpsHealthStatus = configTips.some(
    (tip) => tip.severity === "action",
  )
    ? "error"
    : configTips.length > 0
      ? "warn"
      : "ok";
  const status = worstHealth(hostStatus, configStatus);
  const quiet =
    status === "ok" &&
    report.anyProbed &&
    btcpay != null &&
    findings.length === 0;
  return (
    <div className="space-y-2">
      <RailStatus
        status={status}
        detail={
          status === "ok" && !report.anyProbed ? "Not configured" : undefined
        }
        findings={findings}
        quiet={quiet}
      />
      <p className="text-sm text-[var(--ops-muted)]">
        Snapshot {formatOpsRelative(report.generatedAt)} ·{" "}
        {formatOpsWhen(report.generatedAt)}
        {report.customCa ? " · Private CA" : null}
        {tls.snapshotNote ? ` · ${tls.snapshotNote}` : null}
      </p>
    </div>
  );
}

export function OpsInfraPanel() {
  return (
    <Suspense
      fallback={
        <p className="text-sm text-[var(--ops-muted)]">
          Loading payment infra…
        </p>
      }
    >
      <OpsInfraPanelInner />
    </Suspense>
  );
}
