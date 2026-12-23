"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, ListChecks, RefreshCw, Save, Shield } from "lucide-react";
import { useState } from "react";
import { OpsMarketingStarterShellsCard } from "@/components/ops/marketing-starter-shells-card";
import { OpsShareBar } from "@/components/ops/ops-bar-chart";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { PlatformActivationSettingsPublic } from "@/lib/captain/bridge/setup-chrome-shared";
import {
  DEFAULT_GETTING_STARTED_CHROME_DAYS,
  GETTING_STARTED_CHROME_DAYS_MAX,
  GETTING_STARTED_CHROME_DAYS_MIN,
} from "@/lib/captain/bridge/setup-chrome-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { ActivationStatsSnapshot } from "@/lib/ops/activation-stats-shared";
import {
  ACTIVATION_STAT_STEP_LABELS,
  clampActivationStatsCohortDays,
  DEFAULT_ACTIVATION_STATS_COHORT_DAYS,
} from "@/lib/ops/activation-stats-shared";
import { planIdShortLabel } from "@/lib/ops/ops-cockpit-labels-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

const CTA_STEP_LABELS: Record<string, string> = {
  "setup-accounts": "Set up accounts",
  "plan-budget": "Plan budget",
  "btc-watch": "Bitcoin wallet",
  "import-files": "Import files",
  "connect-bank": "Connect bank",
  "invite-family": "Invite family",
};

function formatCtaStepLabel(stepId: string): string {
  const fromCatalog =
    ACTIVATION_STAT_STEP_LABELS[
      stepId as keyof typeof ACTIVATION_STAT_STEP_LABELS
    ]?.en;
  return fromCatalog ?? CTA_STEP_LABELS[stepId] ?? stepId;
}

const QUERY_KEY = ["ops-marketing-activation-settings"] as const;
const STATS_QUERY_KEY = ["ops-marketing-activation-stats"] as const;

function pct(rate: number): string {
  return `${Math.round(rate * 100)}\u00a0%`;
}

/**
 * Marketing Ops — how long captains keep the Getting started header beacon
 * after first product entry, even when the checklist is complete.
 */
export function OpsMarketingActivationPanel() {
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const body = await captainFetchJson<{
        settings: PlatformActivationSettingsPublic;
      }>("/api/ops/marketing/activation-settings");
      if (!body.settings) throw new Error("Invalid settings response");
      return body.settings;
    },
  });

  const [days, setDays] = useState<string>(
    String(DEFAULT_GETTING_STARTED_CHROME_DAYS),
  );
  // Sync draft from server when loaded/refetched (render-time adjust).
  const [syncedChromeDays, setSyncedChromeDays] = useState<number | null>(null);
  if (
    data?.gettingStartedChromeDays != null &&
    data.gettingStartedChromeDays !== syncedChromeDays
  ) {
    setSyncedChromeDays(data.gettingStartedChromeDays);
    setDays(String(data.gettingStartedChromeDays));
  }

  const save = useMutation({
    mutationFn: async (gettingStartedChromeDays: number) => {
      const body = await captainFetchJson<{
        settings: PlatformActivationSettingsPublic;
      }>("/api/ops/marketing/activation-settings", {
        method: "PATCH",
        body: JSON.stringify({ gettingStartedChromeDays }),
      });
      return body.settings;
    },
    onSuccess: (settings) => {
      void queryClient.setQueryData(QUERY_KEY, settings);
      setSyncedChromeDays(settings.gettingStartedChromeDays);
      setDays(String(settings.gettingStartedChromeDays));
      toast.success("Getting started window saved");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not save");
    },
  });

  const parsed = Number.parseInt(days, 10);
  const valid =
    Number.isFinite(parsed) &&
    parsed >= GETTING_STARTED_CHROME_DAYS_MIN &&
    parsed <= GETTING_STARTED_CHROME_DAYS_MAX;
  const dirty =
    data != null && valid && parsed !== data.gettingStartedChromeDays;

  return (
    <div className="space-y-6">
      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <ListChecks className="size-4 text-[var(--ops-muted)]" />
                Getting started chrome
              </CardTitle>
              <CardDescription className="max-w-2xl text-sm leading-relaxed">
                Header checklist icon stays visible while setup is incomplete.
                After completion it remains for{" "}
                <span className="font-medium text-[var(--ops-fg)]">N days</span>{" "}
                from first product entry (onboarding complete, else account
                created) — so tenants can reopen setup anytime in that window.
              </CardDescription>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <OpsErrorCard
              title="Could not load activation settings"
              message={error.message}
              onRetry={() => void refetch()}
              retrying={isFetching}
            />
          ) : null}

          {isLoading && !data ? (
            <p className="text-sm text-[var(--ops-muted)]">Loading…</p>
          ) : (
            <>
              <div className="grid max-w-md gap-2">
                <Label htmlFor="ops-gs-chrome-days">
                  Days after first product entry
                </Label>
                <Input
                  id="ops-gs-chrome-days"
                  type="number"
                  min={GETTING_STARTED_CHROME_DAYS_MIN}
                  max={GETTING_STARTED_CHROME_DAYS_MAX}
                  className="h-10 font-mono"
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  disabled={save.isPending}
                />
                <p className="text-xs leading-relaxed text-[var(--ops-muted)]">
                  <strong>0</strong> = only while checklist incomplete.{" "}
                  <strong>{DEFAULT_GETTING_STARTED_CHROME_DAYS}</strong> =
                  default. Max{" "}
                  <strong>{GETTING_STARTED_CHROME_DAYS_MAX}</strong> (~10 years)
                  for effectively always-on after first entry.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  size="sm"
                  className="gap-1.5"
                  disabled={!valid || !dirty || save.isPending}
                  onClick={() => save.mutate(parsed)}
                >
                  <Save className="size-3.5" aria-hidden />
                  {save.isPending ? "Saving…" : "Save"}
                </Button>
                {data?.updatedAt ? (
                  <span className="text-xs text-[var(--ops-muted)]">
                    Last updated {formatOpsWhen(data.updatedAt)}
                    {data.source === "defaults" ? " · code defaults" : ""}
                  </span>
                ) : (
                  <span className="text-xs text-[var(--ops-muted)]">
                    Using code default ({DEFAULT_GETTING_STARTED_CHROME_DAYS}{" "}
                    days) until saved
                  </span>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <OpsMarketingStarterShellsCard />

      <OpsMarketingActivationStatsCard />
    </div>
  );
}

/**
 * Read-only funnel: derived product flags only (no balances, emails, secrets).
 */
function OpsMarketingActivationStatsCard() {
  const [cohortDays, setCohortDays] = useState(
    DEFAULT_ACTIVATION_STATS_COHORT_DAYS,
  );
  /** Clamp for fetch only — leave input free so typing is not fight-y. */
  const cohortDaysQuery = clampActivationStatsCohortDays(cohortDays);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: [...STATS_QUERY_KEY, cohortDaysQuery],
    queryFn: async () => {
      const body = await captainFetchJson<{ stats: ActivationStatsSnapshot }>(
        `/api/ops/marketing/activation-stats?days=${cohortDaysQuery}`,
      );
      if (!body.stats) throw new Error("Invalid stats response");
      return body.stats;
    },
  });

  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="size-4 text-[var(--ops-muted)]" />
              Setup funnel
            </CardTitle>
            <CardDescription className="max-w-2xl text-sm leading-relaxed">
              Aggregate setup completion for tenants who signed up in the last{" "}
              <span className="font-medium text-[var(--ops-fg)]">N days</span>.
              Booleans only (bank activity, cash account, holdings, family
              member, BTC watch) —{" "}
              <span className="inline-flex items-center gap-1">
                <Shield className="size-3" aria-hidden />
                no balances, IBANs, keys, or emails
              </span>
              .
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="ops-activation-cohort" className="sr-only">
              Cohort days
            </Label>
            <Input
              id="ops-activation-cohort"
              type="number"
              min={7}
              max={365}
              className="h-9 w-20 font-mono"
              value={cohortDays}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(n)) setCohortDays(n);
              }}
              onBlur={() => {
                setCohortDays(clampActivationStatsCohortDays(cohortDays));
              }}
            />
            <span className="text-xs text-[var(--ops-muted)]">days</span>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <OpsErrorCard
            title="Could not load activation stats"
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        ) : null}

        {isLoading && !data ? (
          <p className="text-sm text-[var(--ops-muted)]">Loading funnel…</p>
        ) : null}

        {data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile
                label="Cohort (real tenants)"
                value={data.cohortTotal}
              />
              <StatTile
                label="Onboarding complete"
                value={data.onboardingCompleted}
                hint={
                  data.cohortTotal > 0
                    ? pct(data.onboardingCompleted / data.cohortTotal)
                    : undefined
                }
              />
              <StatTile
                label="Core setup done"
                value={data.fullyActivated}
                hint={
                  data.cohortTotal > 0
                    ? pct(data.fullyActivated / data.cohortTotal)
                    : undefined
                }
              />
              <StatTile
                label="Free · invite still open"
                value={data.freeMissingInvite}
                hint="Plan-lock proxy"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ops-muted)]">
                Step completion
              </p>
              <ul className="space-y-2">
                {data.steps.map((step) => (
                  <li key={step.stepId}>
                    <OpsShareBar
                      label={ACTIVATION_STAT_STEP_LABELS[step.stepId].en}
                      value={`${step.completed}/${data.cohortTotal} · ${pct(step.rate)}`}
                      pct={Math.round(step.rate * 100)}
                      barClassName="bg-[var(--captain-gold)]/70"
                    />
                  </li>
                ))}
              </ul>
            </div>

            {data.byPlan.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ops-muted)]">
                  By plan (cohort)
                </p>
                <div className="ops-phone-stack overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[var(--ops-border)] text-xs text-[var(--ops-muted)]">
                        <th className="py-1.5 font-medium">Plan</th>
                        <th className="py-1.5 font-medium">Tenants</th>
                        <th className="py-1.5 font-medium">Fully activated</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byPlan.map((row) => (
                        <tr
                          key={row.planId}
                          className="border-b border-[var(--ops-border)]/60"
                        >
                          <td className="py-1.5 text-sm font-medium">
                            {planIdShortLabel(row.planId)}
                          </td>
                          <td
                            data-label="Tenants"
                            className="py-1.5 font-mono text-sm"
                          >
                            {row.tenants}
                          </td>
                          <td
                            data-label="Fully activated"
                            className="py-1.5 font-mono text-sm"
                          >
                            {row.fullyActivated}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {data.byFocus.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ops-muted)]">
                  By focus
                </p>
                <ul className="space-y-1 text-sm">
                  {data.byFocus.map((row) => (
                    <li key={row.focus} className="flex justify-between gap-3">
                      <span className="font-mono text-xs">{row.focus}</span>
                      <span className="font-mono text-xs text-[var(--ops-muted)]">
                        {row.coreComplete}/{row.tenants} core · d1{" "}
                        {row.completedByDay1} · d7 {row.completedByDay7}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {data.ctaClicks.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ops-muted)]">
                  Next-step clicks
                </p>
                <ul className="space-y-1 text-sm">
                  {data.ctaClicks.map((row) => (
                    <li key={row.stepId} className="flex justify-between gap-3">
                      <span className="text-sm">
                        {formatCtaStepLabel(row.stepId)}
                      </span>
                      <span className="font-mono text-xs text-[var(--ops-muted)]">
                        {row.tenants}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <p className="text-xs text-[var(--ops-muted)]">
              As of {formatOpsWhen(data.asOf)} · card seen{" "}
              {data.funnel.cardSeen} · dismissed before core{" "}
              {data.funnel.dismissedBeforeCore} · reopened{" "}
              {data.funnel.reopened}. Invite and Bitcoin do not count as core.
              Dismiss is stored per captain.
            </p>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: number;
  hint?: string;
}) {
  return (
    <div className="rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)]/40 px-3 py-2.5">
      <p className="text-xs text-[var(--ops-muted)]">{label}</p>
      <p className="mt-0.5 font-mono text-xl font-semibold tabular-nums">
        {value}
      </p>
      {hint ? (
        <p className="mt-0.5 text-xs text-[var(--ops-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}
