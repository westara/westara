"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback } from "react";

import {
  EmailPreviewGallery,
  useEmailPreviewAssetOrigin,
} from "@/components/email/email-preview-gallery";
import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsDocsLink } from "@/components/ops/ops-page-docs-links";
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
import {
  buildMailPostureTips,
  formatMailClientEndpointAltLine,
  formatMailClientEndpointLine,
  formatMailFromKindLabel,
  mailCheckStatus,
  type OpsMailPostureReport,
  WESTARA_MAIL_CLIENT_SETUP_HINT,
  WESTARA_MAIL_LANES,
} from "@/lib/ops/mail-posture-shared";
import { OPS_INLINE_DOC_REFS } from "@/lib/ops/ops-docs-shared";
import { parseOpsMailPageTab } from "@/lib/ops/ops-mail-tabs-shared";
import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import { formatOpsRelative } from "@/lib/ops/ops-time-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";
import { cn } from "@/lib/utils";

const QUERY_KEY = ["ops-mail-posture"] as const;

export function OpsMailPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const mailTab = parseOpsMailPageTab(searchParams.get("tab"));
  const assetOrigin = useEmailPreviewAssetOrigin();

  const setMailTab = useCallback(
    (next: "posture" | "templates") => {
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
      fetchOpsReport<OpsMailPostureReport>("/api/ops/mail-posture"),
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });

  const report = data?.report;
  const isTemplates = mailTab === "templates";

  return (
    <>
      <OpsPageHeader
        title={isTemplates ? "Templates" : "Mail"}
        description={
          isTemplates
            ? "Live fixture preview of transactional mail — same builders as send, nothing sent"
            : "Live env for this deploy — Resend transactional, Zoho humans, notes consent in Westara. No send probes, no vendor APIs"
        }
        backHref="/ops"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/ops/marketing?tab=notes"
              className="captain-focus-ring inline-flex h-8 items-center rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2.5 text-xs font-medium text-[var(--ops-fg)] hover:bg-[var(--ops-hover)]"
            >
              Notizen consent →
            </Link>
            {isTemplates ? null : (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={isFetching}
                aria-label={isFetching ? "Refreshing…" : "Refresh mail posture"}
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
          aria-label="Mail workspace"
          tabs={[
            { id: "posture", label: "Posture" },
            { id: "templates", label: "Templates" },
          ]}
          activeTab={mailTab}
          onTabChange={setMailTab}
        />
      </div>

      {isTemplates ? (
        <EmailPreviewGallery assetOrigin={assetOrigin} tone="ops" />
      ) : null}

      {!isTemplates && isLoading ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading mail posture…</span>
          <Skeleton className="h-20 w-full bg-[var(--ops-hover)]" />
          <Skeleton className="h-48 w-full bg-[var(--ops-hover)]" />
        </div>
      ) : null}

      {!isTemplates && error ? (
        <div className="mb-6">
          <OpsErrorCard
            title="Could not load mail posture"
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        </div>
      ) : null}

      {!isTemplates && report ? (
        <div className="space-y-5">
          <MailDecisionStrip report={report} />

          <Card className={OPS_CARD_CLASS}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Lanes</CardTitle>
              <CardDescription>
                Strict split — do not mix From hosts
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="divide-y divide-[var(--ops-border)]">
                {WESTARA_MAIL_LANES.map((lane) => (
                  <li
                    key={lane.id}
                    className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-sm"
                  >
                    <span className="font-medium text-[var(--ops-fg)]">
                      {lane.label}
                    </span>
                    <span className="text-[var(--ops-muted)]">
                      {lane.from} · {lane.via}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card className={OPS_CARD_CLASS}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">This deployment</CardTitle>
              <CardDescription>
                <code className="text-sm">RESEND_API_KEY</code> /{" "}
                <code className="text-sm">BREVO_API_KEY</code> presence +{" "}
                <code className="text-sm">EMAIL_FROM</code> /{" "}
                <code className="text-sm">EMAIL_REPLY_TO</code> — never the keys
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1 text-sm">
                <p className="text-sm font-medium uppercase tracking-wide text-[var(--ops-muted)]">
                  From
                </p>
                <p className="font-medium text-[var(--ops-fg)]">
                  {report.env.emailFrom ?? "Unset"}
                </p>
                <p className="text-sm text-[var(--ops-muted)]">
                  {formatMailFromKindLabel(report.env.fromKind)}
                  {report.env.emailFrom
                    ? ""
                    : ` · adapter ${report.env.resolvedFrom}`}
                </p>
              </div>
              <div className="space-y-1 text-sm">
                <p className="text-sm font-medium uppercase tracking-wide text-[var(--ops-muted)]">
                  Reply-To
                </p>
                <p className="font-medium text-[var(--ops-fg)]">
                  {report.env.replyTo}
                </p>
                <p className="text-sm text-[var(--ops-muted)]">
                  {report.env.replyToSource === "default"
                    ? "Default when EMAIL_REPLY_TO is unset"
                    : "From EMAIL_REPLY_TO"}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className={OPS_CARD_CLASS}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Env checks</CardTitle>
              <CardDescription>
                Baked at deploy — redeploy after Vercel env changes
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {report.checks.map((check) => {
                  const status = mailCheckStatus(check, report.env.fromKind);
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
                                ? "warn"
                                : "error"
                          }
                          label={
                            status === "ok"
                              ? "Pass"
                              : status === "warn"
                                ? "Warn"
                                : "Fail"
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

          <Card className={OPS_CARD_CLASS}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Dashboards</CardTitle>
              <CardDescription>
                Link-out only — no Zoho, Cloudflare, Resend, or Brevo API
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="m-0 divide-y divide-[var(--ops-border)] p-0">
                {report.deepLinks.map((link) => (
                  <li
                    key={link.id}
                    className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                  >
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="captain-focus-ring text-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
                    >
                      {link.label}
                    </a>
                    <span className="text-sm text-[var(--ops-muted)]">
                      {link.hint}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <details className="rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-3 py-2.5">
            <summary className="cursor-pointer text-sm font-medium text-[var(--ops-fg)]">
              Alias map, clients, runbook
            </summary>
            <div className="mt-3 space-y-4">
              <div>
                <p className="text-sm font-medium text-[var(--ops-muted)]">
                  Zoho apex · not Resend · catch-all off
                </p>
                <ul className="mt-1 divide-y divide-[var(--ops-border)]">
                  {report.aliases.map((alias) => (
                    <li
                      key={alias.address}
                      className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5 text-sm"
                    >
                      <span className="font-medium text-[var(--ops-fg)]">
                        {alias.address}
                      </span>
                      <span className="text-[var(--ops-muted)]">
                        {alias.mailbox} · {alias.use}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-sm font-medium text-[var(--ops-muted)]">
                  Apple Mail · Zoho EU org
                </p>
                <dl className="mt-1 space-y-1.5 text-sm">
                  {report.clientEndpoints.map((endpoint) => {
                    const alt = formatMailClientEndpointAltLine(endpoint);
                    return (
                      <div key={endpoint.id} className="space-y-1.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                          <dt className="text-[var(--ops-muted)]">
                            {endpoint.label}
                          </dt>
                          <dd className="font-mono tabular-nums text-[var(--ops-fg)]">
                            {formatMailClientEndpointLine(endpoint)}
                          </dd>
                        </div>
                        {alt ? (
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                            <dt className="text-[var(--ops-muted)]">
                              {endpoint.label} alt
                            </dt>
                            <dd className="font-mono tabular-nums text-[var(--ops-fg)]">
                              {alt}
                            </dd>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <dt className="text-[var(--ops-muted)]">User</dt>
                    <dd className="text-[var(--ops-fg)]">
                      {report.clientUsernameHint}
                    </dd>
                  </div>
                </dl>
                <p className="mt-2 text-sm text-[var(--ops-muted)]">
                  {WESTARA_MAIL_CLIENT_SETUP_HINT}
                </p>
              </div>
              <div>
                <OpsDocsLink compact refs={OPS_INLINE_DOC_REFS.mailRunbook} />
                <ul className="mt-1 list-disc space-y-1 pl-4 text-sm text-[var(--ops-muted)]">
                  {report.playbook.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            </div>
          </details>
        </div>
      ) : null}
    </>
  );
}

function MailDecisionStrip({ report }: { report: OpsMailPostureReport }) {
  const findings = buildMailPostureTips({
    checks: report.checks,
    fromKind: report.env.fromKind,
  }).filter((tip) => tip.severity !== "info");
  const quiet = findings.length === 0;
  return (
    <section
      className={cn(
        "rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5",
        report.status === "ok" && "border-[var(--ops-border)]",
        report.status === "warn" &&
          "border-amber-500/35 dark:border-amber-500/30",
        report.status === "error" && "border-red-500/35 dark:border-red-500/30",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <HealthStatusPill status={report.status} detail={report.detail} />
        {quiet ? (
          <p className="text-sm text-[var(--ops-muted)]">No action</p>
        ) : (
          <p className="text-sm text-[var(--ops-muted)]">
            {formatMailFromKindLabel(report.env.fromKind)}
            {report.env.resendApiKeySet ? " · Resend set" : " · Resend missing"}
          </p>
        )}
      </div>
      {quiet ? (
        <p className="mt-2 text-sm text-[var(--ops-muted)]">
          {formatMailFromKindLabel(report.env.fromKind)}
          {report.env.resendApiKeySet ? " · Resend set" : " · Resend missing"}
          {" · "}
          Checked {formatOpsRelative(report.generatedAt)}
        </p>
      ) : (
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
      )}
    </section>
  );
}
