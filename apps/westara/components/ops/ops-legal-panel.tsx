"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";
import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsLegalOperatorPanel } from "@/components/ops/ops-legal-operator-panel";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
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
import type { OpsLegalPostureReport } from "@/lib/ops/legal-posture-shared";
import { parseOpsLegalPageTab } from "@/lib/ops/ops-legal-tabs-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import { formatOpsRelative, formatOpsWhen } from "@/lib/ops/ops-time-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";
import { cn } from "@/lib/utils";

const QUERY_KEY = ["ops-legal-posture"] as const;

export function OpsLegalPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const legalTab = parseOpsLegalPageTab(searchParams.get("tab"));

  const setLegalTab = useCallback(
    (next: "posture" | "operator") => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "posture") params.delete("tab");
      else params.set("tab", next);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () =>
      fetchOpsReport<OpsLegalPostureReport>("/api/ops/legal-posture"),
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });

  const report = data?.report;
  const isOperator = legalTab === "operator";

  return (
    <>
      <OpsPageHeader
        title="Legal"
        description="Company identity on Imprint, Privacy, Terms, the site footer, and mail. Policy text stays in git."
        backHref="/ops"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/ops/contracts"
              className="captain-focus-ring inline-flex h-8 items-center rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2.5 text-xs font-medium text-[var(--ops-fg)] hover:bg-[var(--ops-hover)]"
            >
              Contracts queue →
            </Link>
            {isOperator ? null : (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={isFetching}
                aria-label={
                  isFetching ? "Refreshing…" : "Refresh legal posture"
                }
                onClick={() => void refetch()}
              >
                <RefreshCw
                  className={cn("size-3.5", isFetching && "ops-spin")}
                  aria-hidden
                />
                Refresh
              </Button>
            )}
          </div>
        }
      />

      <div className="mb-5">
        <OpsPageTabs
          aria-label="Legal workspace"
          tabs={[
            { id: "posture", label: "Posture" },
            { id: "operator", label: "Identity" },
          ]}
          activeTab={legalTab}
          onTabChange={setLegalTab}
        />
      </div>

      {isOperator ? <OpsLegalOperatorPanel /> : null}

      {!isOperator && isLoading ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading legal posture…</span>
          <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {!isOperator && error ? (
        <div className="mb-6">
          <OpsErrorCard
            title="Could not load legal posture"
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        </div>
      ) : null}

      {!isOperator && report ? (
        <div className="space-y-5">
          <section
            className={cn(
              "rounded-xl border bg-[var(--ops-panel)] px-5 py-4 sm:px-6",
              report.status === "ok" && "border-[var(--ops-border)]",
              report.status === "warn" &&
                "border-amber-500/35 dark:border-amber-500/30",
              report.status === "error" &&
                "border-red-500/35 dark:border-red-500/30",
            )}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <HealthStatusPill status={report.status} detail={report.detail} />
              <p className="text-sm text-[var(--ops-muted)]">
                {report.status === "ok" ? "No action" : report.detail}
              </p>
            </div>
            {report.status === "ok" ? (
              <p className="mt-2 text-sm text-[var(--ops-muted)]">
                {report.detail}
                {" · "}
                Checked {formatOpsRelative(report.generatedAt)} ·{" "}
                {formatOpsWhen(report.generatedAt)}
              </p>
            ) : (
              <p className="mt-2 text-sm text-[var(--ops-muted)]">
                Checked {formatOpsRelative(report.generatedAt)} ·{" "}
                {formatOpsWhen(report.generatedAt)}
              </p>
            )}
          </section>

          <Card className="border-[var(--ops-border)]">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Company</CardTitle>
                  <CardDescription>
                    {report.operator.source === "ops"
                      ? "Saved in Ops"
                      : "Catalog defaults — save Identity to pin this record"}
                  </CardDescription>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setLegalTab("operator")}
                >
                  Edit identity
                </Button>
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1 text-sm">
                <p className="font-medium text-[var(--ops-fg)]">
                  {report.operator.operatorName}
                </p>
                <p className="text-sm text-[var(--ops-muted)]">
                  {report.operator.legalForm}
                  {report.operator.partners.length > 0
                    ? ` · ${report.operator.partners.join(" · ")}`
                    : ""}
                </p>
                <p className="whitespace-pre-line text-sm text-[var(--ops-muted)]">
                  {report.operator.addressLines.join("\n")}
                </p>
                <p className="text-sm text-[var(--ops-muted)]">
                  {report.operator.email}
                  {report.operator.phone ? ` · ${report.operator.phone}` : ""}
                </p>
                {report.operator.vatId ? (
                  <p className="text-sm text-[var(--ops-muted)]">
                    USt-IdNr. {report.operator.vatId}
                  </p>
                ) : null}
                <p className="text-sm text-[var(--ops-muted)]">
                  Last updated {report.operator.policyVersion}
                </p>
              </div>
              <div className="space-y-2 text-sm">
                <p className="text-sm font-medium uppercase tracking-wide text-[var(--ops-muted)]">
                  Public pages
                </p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["Imprint", report.links.imprintHref],
                      ["Privacy", report.links.privacyHref],
                      ["Terms", report.links.termsHref],
                      ["Plans", report.links.plansHref],
                    ] as const
                  ).map(([label, href]) => (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="captain-focus-ring rounded-md border border-[var(--ops-border)] px-2.5 py-1 text-sm font-medium text-[var(--ops-fg)] hover:bg-[var(--ops-hover)]"
                    >
                      {label} ↗
                    </a>
                  ))}
                </div>
                <p className="text-sm text-[var(--ops-muted)]">
                  {report.links.marketingOrigin}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="border-[var(--ops-border)]">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Checklist</CardTitle>
              <CardDescription>
                Required identity and live pages. Phone and VAT stay off public
                pages until you add them.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {report.checks.map((check) => {
                  const status: OpsHealthStatus | null =
                    check.pass === true
                      ? "ok"
                      : check.pass === false
                        ? check.severity === "optional"
                          ? "warn"
                          : "error"
                        : null;
                  return (
                    <li
                      key={check.id}
                      className="rounded-md border border-[var(--ops-border)] px-2.5 py-1.5 text-sm"
                    >
                      <div className="flex items-start gap-2">
                        <StatusPill
                          className="mt-0.5"
                          status={
                            status === "ok"
                              ? "passed"
                              : status === "warn"
                                ? "optional_missing"
                                : status === "error"
                                  ? "error"
                                  : "unknown"
                          }
                          label={
                            status === "ok"
                              ? "Pass"
                              : status === "warn"
                                ? "Optional"
                                : status === "error"
                                  ? "Fail"
                                  : "Not checked"
                          }
                        />
                        <div className="min-w-0">
                          <span className="font-medium text-[var(--ops-fg)]">
                            {check.label}
                          </span>
                          <span className="mt-0.5 block text-sm text-[var(--ops-muted)]">
                            {check.detail}
                          </span>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>

          {report.probes.length > 0 ? (
            <Card className="border-[var(--ops-border)]">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Live pages</CardTitle>
                <CardDescription>
                  Fetches www Imprint, Privacy, and Terms
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {report.probes.map((probe) => (
                    <li
                      key={probe.path}
                      className="flex flex-wrap items-center gap-2 text-sm"
                    >
                      <StatusPill
                        status={probe.ok ? "ok" : "error"}
                        label={probe.ok ? "OK" : "Fail"}
                      />
                      <a
                        href={probe.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="captain-focus-ring rounded-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
                      >
                        {probe.path}
                      </a>
                      <span className="text-[var(--ops-muted)]">
                        {probe.detail}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <details className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-2.5">
            <summary className="captain-focus-ring cursor-pointer rounded-sm text-sm font-medium text-[var(--ops-fg)]">
              Legal runbook notes
            </summary>
            <ul className="mt-2.5 list-disc space-y-1 pl-4 text-sm text-[var(--ops-muted)]">
              {report.playbook.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}
    </>
  );
}
