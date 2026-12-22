"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { OpsAuthTileSwitches } from "@/components/ops/ops-auth-tile-switches";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsSessionHealthTiles } from "@/components/ops/ops-session-security-panel";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { StatusPill } from "@/components/ops/status-pill";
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
  type AuthFunnelPulseSlice,
  formatAuthFunnelRate,
} from "@/lib/analytics/auth-funnel-outcomes-shared";
import {
  OPS_AUTH_ENABLE_APPLE_STEPS,
  OPS_AUTH_ENABLE_GOOGLE_STEPS,
  OPS_AUTH_KILL_LINES,
} from "@/lib/ops/ops-auth-enable-runbook-shared";
import { visibleOpsAuthFindings } from "@/lib/ops/ops-auth-ops-shared";
import {
  fetchOpsCockpitQuery,
  OPS_COCKPIT_QUERY_KEY,
} from "@/lib/ops/ops-cockpit-query-shared";
import type { OpsCockpitAuthControls } from "@/lib/ops/ops-cockpit-shared";
import {
  isElevatedLoginFailure,
  OPS_LOGIN_FAILURE_ACTIONS,
} from "@/lib/ops/ops-early-access-pulse-shared";
import { OPS_CARD_CLASS } from "@/lib/ops/ops-ui-shared";
import { cn } from "@/lib/utils";

const OPS_TEXT_LINK =
  "captain-focus-ring rounded-sm text-[var(--ops-fg)] underline-offset-2 hover:underline";

export function OpsAuthPanel() {
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: OPS_COCKPIT_QUERY_KEY,
    queryFn: fetchOpsCockpitQuery,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const authTile = data?.report.stack?.find((tile) => tile.id === "auth");
  const controls = authTile?.auth;
  const funnel = data?.report.earlyAccess?.authFunnel ?? null;

  useEffect(() => {
    if (!funnel || window.location.hash !== "#passwords") return;
    document.getElementById("passwords")?.scrollIntoView({ block: "start" });
  }, [funnel]);

  return (
    <>
      <OpsPageHeader
        title="Auth"
        description="Sign-in gates for captains. Keys stay in Vercel."
        backHref="/ops"
        actions={
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={isFetching}
            aria-label={isFetching ? "Refreshing…" : "Refresh auth posture"}
            onClick={() => void refetch()}
          >
            <RefreshCw
              className={cn("size-3.5", isFetching && "ops-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        }
      />

      {error ? (
        <OpsErrorCard
          title="Could not load auth posture"
          message={error instanceof Error ? error.message : "Unknown error"}
        />
      ) : null}

      {isLoading ? (
        <div className="space-y-4" role="status" aria-busy="true">
          <span className="sr-only">Loading auth posture…</span>
          <Skeleton className="h-36 rounded-lg" />
          <Skeleton className="h-28 rounded-lg" />
          <Skeleton className="h-48 rounded-lg" />
        </div>
      ) : null}

      {authTile && controls ? (
        <div className="space-y-4">
          <AuthStatus tileStatus={authTile.status} controls={controls} />

          <PasswordAttempts funnel={funnel} />

          <Card className={OPS_CARD_CLASS}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Switches</CardTitle>
              <CardDescription>
                Confirm before a risky change. Env hard-off still wins.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <OpsAuthTileSwitches controls={controls} layout="rows" />
            </CardContent>
          </Card>

          <OpsSessionHealthTiles />

          <Card className={OPS_CARD_CLASS}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Enable and kill</CardTitle>
            </CardHeader>
            <CardContent className="divide-y divide-[var(--ops-border)]">
              <AuthEnableDetails
                title="Production enable — Google"
                description="Cloud only. Never production client IDs on *.vercel.app"
                steps={OPS_AUTH_ENABLE_GOOGLE_STEPS}
                defaultOpen={
                  controls.social.googleEnabled &&
                  !controls.social.googleSecrets
                }
              />
              <AuthEnableDetails
                title="Production enable — Apple"
                description="After Google, or skip if Apple secrets stay unset"
                steps={OPS_AUTH_ENABLE_APPLE_STEPS}
                defaultOpen={
                  controls.social.appleEnabled && !controls.social.appleSecrets
                }
              />
              <details className="open:pb-1">
                <summary className="cursor-pointer py-3 text-sm font-medium text-[var(--ops-fg)]">
                  Kill / rollback
                </summary>
                <ul className="mt-1 space-y-2 pb-1 text-sm leading-relaxed text-[var(--ops-muted)]">
                  {OPS_AUTH_KILL_LINES.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
            </CardContent>
          </Card>

          <p className="text-sm text-[var(--ops-muted)]">
            <Link href="/ops/mfa" className={OPS_TEXT_LINK}>
              Staff MFA
            </Link>
            <span aria-hidden> · </span>
            <Link href="/ops/staff" className={OPS_TEXT_LINK}>
              Staff
            </Link>
            <span aria-hidden> · </span>
            Signup and verify counts stay on Cockpit Pulse.
          </p>
        </div>
      ) : null}
    </>
  );
}

function PasswordAttempts({ funnel }: { funnel: AuthFunnelPulseSlice | null }) {
  const elevated = funnel != null && isElevatedLoginFailure(funnel);
  const lead = !funnel
    ? "Password attempt counts are not on this report."
    : elevated
      ? `${formatAuthFunnelRate(funnel.loginErrorRate7d)} of password attempts failed in 7 days · ${funnel.loginFailed7d} failed / ${funnel.loginSuccess7d} ok.`
      : `${funnel.loginSuccess7d} ok · ${funnel.loginFailed7d} failed in 7 days. A failure is a wrong password. No action.`;
  return (
    <section
      id="passwords"
      aria-label="Password attempts"
      className={cn(
        "scroll-mt-28 rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5 lg:scroll-mt-6",
        elevated
          ? "border-amber-500/35 dark:border-amber-500/30"
          : "border-[var(--ops-border)]",
      )}
    >
      <div className="flex items-start gap-3">
        <StatusPill
          status={elevated ? "warn" : "ok"}
          label={elevated ? "Warn" : "OK"}
          className="mt-0.5"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-[var(--ops-fg)]">
            Password attempts
          </p>
          <p className="mt-0.5 text-sm leading-relaxed text-[var(--ops-muted)]">
            {lead}
          </p>
          {elevated ? (
            <ul className="mt-2 divide-y divide-[var(--ops-border)]">
              {OPS_LOGIN_FAILURE_ACTIONS.map((line) => (
                <li
                  key={line}
                  className="py-2 text-sm leading-relaxed text-[var(--ops-muted)] first:pt-1 last:pb-0"
                >
                  {line}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function AuthStatus({
  tileStatus,
  controls,
}: {
  tileStatus: "ok" | "warn" | "error";
  controls: OpsCockpitAuthControls;
}) {
  const { status, items } = visibleOpsAuthFindings(tileStatus, controls);
  const quiet = items.length === 0;
  return (
    <section
      aria-label="Auth status"
      className={cn(
        "rounded-xl border bg-[var(--ops-panel)] px-4 py-3 sm:px-5",
        status === "ok" && "border-[var(--ops-border)]",
        status === "warn" && "border-amber-500/35 dark:border-amber-500/30",
        status === "error" && "border-red-500/35 dark:border-red-500/30",
      )}
    >
      <div className={cn("flex gap-3", quiet ? "items-center" : "items-start")}>
        <StatusPill
          status={status}
          label={status === "ok" ? "OK" : status === "error" ? "Error" : "Warn"}
          className={quiet ? undefined : "mt-0.5"}
        />
        {quiet ? (
          <p className="text-sm text-[var(--ops-muted)]">No action</p>
        ) : (
          <ul className="m-0 min-w-0 flex-1 list-none divide-y divide-[var(--ops-border)] p-0">
            {items.map((tip) => (
              <li key={tip.id} className="py-3 first:pt-0 last:pb-0">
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
      </div>
    </section>
  );
}

function AuthEnableDetails({
  title,
  description,
  steps,
  defaultOpen,
}: {
  title: string;
  description: string;
  steps: readonly { id: string; title: string; detail: string }[];
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      className="open:pb-3"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer py-3 text-sm font-medium text-[var(--ops-fg)]">
        {title}
      </summary>
      <p className="text-sm text-[var(--ops-muted)]">{description}</p>
      <ol className="mt-3 space-y-3">
        {steps.map((step, index) => (
          <li key={step.id} className="flex gap-3">
            <OpsMetricChip className="mt-0.5 h-5 min-w-5 justify-center px-0">
              {index + 1}
            </OpsMetricChip>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--ops-fg)]">
                {step.title}
              </p>
              <p className="text-sm leading-relaxed text-[var(--ops-muted)]">
                {step.detail}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}
