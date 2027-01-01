"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { OpsMarketingCopyLintCard } from "@/components/ops/marketing-copy-lint-card";
import {
  GtmStatusPill,
  planLabel,
} from "@/components/ops/marketing-gtm-ui-shared";
import { OpsMarketingUtmBuilderCard } from "@/components/ops/marketing-utm-builder-card";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type {
  GtmWorkspaceSnapshot,
  OpsMarketingPageTab,
} from "@/lib/billing/gtm-shared";
import { buildSurfaceHealthRows } from "@/lib/billing/gtm-surface-shared";
import type { OpsMarketingPulseSnapshot } from "@/lib/ops/marketing-pulse-shared";
import type { PostizOpsSnapshot } from "@/lib/ops/postiz-ops-shared";
import { cn } from "@/lib/utils";

type Props = {
  data: GtmWorkspaceSnapshot | undefined;
  isLoading: boolean;
  onNavigateTab: (tab: OpsMarketingPageTab) => void;
};

type DeltaInfo = {
  text: string;
  tone: "positive" | "negative" | "neutral";
};

function deltaInfo(current: number | null, previous: number | null): DeltaInfo {
  if (current == null) return { text: "Umami unset", tone: "neutral" };
  if (previous == null) return { text: "Prev –", tone: "neutral" };
  const diff = current - previous;
  if (diff > 0) return { text: `+${diff} vs ${previous}`, tone: "positive" };
  if (diff < 0) return { text: `${diff} vs ${previous}`, tone: "negative" };
  return { text: `Flat (${previous})`, tone: "neutral" };
}

export function OpsMarketingLivePanel({
  data,
  isLoading,
  onNavigateTab,
}: Props) {
  const [surfaceAudience, setSurfaceAudience] = useState<
    "all" | "free" | "solo"
  >("all");

  const pulseQuery = useQuery({
    queryKey: ["ops-marketing-pulse"],
    queryFn: async () => {
      const body = await captainFetchJson<{ pulse: OpsMarketingPulseSnapshot }>(
        "/api/ops/marketing/pulse",
      );
      if (!body.pulse) throw new Error("Invalid pulse response");
      return body.pulse;
    },
    staleTime: 60_000,
  });

  const surfaceHealth = useMemo(() => {
    if (!data) return [];
    const audience =
      surfaceAudience === "free"
        ? { planId: "saas_free" as const }
        : surfaceAudience === "solo"
          ? { planId: "saas_pro" as const }
          : {};
    return buildSurfaceHealthRows({
      campaigns: data.campaigns,
      offers: data.offers,
      audience,
    });
  }, [data, surfaceAudience]);

  const stats = useMemo(() => {
    if (!data) return null;
    const liveOffers = data.offers.filter((o) => o.status === "live").length;
    const liveCampaigns = data.campaigns.filter(
      (c) => c.effectiveStatus === "live",
    ).length;
    const liveSurfaces = surfaceHealth.filter((r) => r.live).length;
    return {
      liveOffers,
      liveCampaigns,
      liveSurfaces,
      surfaceTotal: surfaceHealth.length,
    };
  }, [data, surfaceHealth]);

  const pulse = pulseQuery.data;
  const cur = pulse?.currentWeek ?? null;
  const prev = pulse?.previousWeek ?? null;
  const subscriptionsEnabled =
    pulse?.launchGates.subscriptionsEnabled ??
    data?.env.subscriptionsEnabled ??
    false;
  const trialDays = pulse?.launchGates.trialDays ?? data?.env.trialDays ?? 34;
  const liveBankSyncPublic = pulse?.launchGates.liveBankSyncPublic ?? false;
  const btcPayPublic = pulse?.launchGates.btcPayPublic ?? false;

  return (
    <div className="space-y-6">
      {/* Band 1 — Weekly Growth Pulse (Friday 15-min review at a glance) */}
      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0 pb-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3
                className="size-4 text-[var(--ops-muted)]"
                aria-hidden
              />
              Weekly growth pulse
            </CardTitle>
            <CardDescription>
              {cur
                ? `${cur.label} vs ${prev?.label ?? "prior week"} (Europe/Berlin).`
                : "Current ISO week vs prior week (Europe/Berlin)."}
            </CardDescription>
          </div>
          <Link
            href="/ops/funnel"
            className="captain-focus-ring inline-flex items-center gap-1 text-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
          >
            Full funnel
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        </CardHeader>
        <CardContent className="space-y-4">
          {pulseQuery.isLoading ? (
            <p className="text-sm text-[var(--ops-muted)]">
              Loading weekly pulse…
            </p>
          ) : pulseQuery.error || !pulse ? (
            <p className="text-sm text-[var(--ops-muted)]">
              Weekly pulse unavailable. Open Funnel for cohort tables.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <PulseTile
                  label="Visits"
                  value={cur?.visits == null ? "–" : String(cur.visits)}
                  delta={deltaInfo(cur?.visits ?? null, prev?.visits ?? null)}
                />
                <PulseTile
                  label="Sign-ups"
                  value={String(cur?.signUps ?? 0)}
                  delta={deltaInfo(cur?.signUps ?? 0, prev?.signUps ?? null)}
                />
                <PulseTile
                  label="Trial starts"
                  value={String(cur?.trialStarts ?? 0)}
                  delta={deltaInfo(
                    cur?.trialStarts ?? 0,
                    prev?.trialStarts ?? null,
                  )}
                />
                <PulseTile
                  label="First imports"
                  value={String(cur?.firstImports ?? 0)}
                  delta={deltaInfo(
                    cur?.firstImports ?? 0,
                    prev?.firstImports ?? null,
                  )}
                />
                <PulseTile
                  label="Conversions"
                  value={String(cur?.conversions ?? 0)}
                  delta={deltaInfo(
                    cur?.conversions ?? 0,
                    prev?.conversions ?? null,
                  )}
                />
              </div>

              <div className="grid gap-4 border-t border-[var(--ops-border)] pt-3 md:grid-cols-2">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[var(--ops-muted)]">
                    Top channels ({pulse.windowDays}d)
                  </p>
                  {pulse.topSources.length === 0 ? (
                    <p className="text-xs text-[var(--ops-muted)]">
                      No attributed sign-ups yet.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {pulse.topSources.map((row) => (
                        <OpsMetricChip key={row.key}>
                          {row.key} · {row.signUps} ({row.firstImports} imp)
                        </OpsMetricChip>
                      ))}
                    </div>
                  )}
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-[var(--ops-muted)]">
                    Top pillars ({pulse.windowDays}d)
                  </p>
                  {pulse.topCampaigns.length === 0 ? (
                    <p className="text-xs text-[var(--ops-muted)]">
                      No utm_campaign sign-ups yet.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {pulse.topCampaigns.map((row) => (
                        <OpsMetricChip key={row.key}>
                          {row.key} · {row.signUps} ({row.firstImports} imp)
                        </OpsMetricChip>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Band 2 — Launch Gates & Publishing Cadence side by side */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck
                className="size-4 text-[var(--ops-muted)]"
                aria-hidden
              />
              Commercial &amp; launch gates
            </CardTitle>
            <CardDescription>
              Live production truth mirrored to Grok bots via{" "}
              <code className="font-mono text-xs">bot-digest</code>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-[var(--ops-border)] text-sm">
              <GateRow
                label="Subscriptions"
                detail={`Trial ${trialDays}d Solo · Stripe ${data?.env.stripeConfigured ? "wired" : "unset"}`}
                state={subscriptionsEnabled ? "live" : "gated"}
                stateLabel={subscriptionsEnabled ? "Live" : "Standby"}
              />
              <GateRow
                label="Public offers"
                detail={`${isLoading ? "…" : (stats?.liveCampaigns ?? 0)} active promos · ${isLoading ? "…" : (stats?.liveSurfaces ?? 0)}/${isLoading ? "…" : (stats?.surfaceTotal ?? 0)} surfaces`}
                state={(stats?.liveOffers ?? 0) > 0 ? "live" : "gated"}
                stateLabel={`${isLoading ? "…" : (stats?.liveOffers ?? 0)} live`}
              />
              <GateRow
                label="Live bank sync (finAPI)"
                detail={
                  liveBankSyncPublic
                    ? "Production finAPI live: bank claims unlocked"
                    : "Sandbox: keep live bank sync out of external claims"
                }
                state={liveBankSyncPublic ? "live" : "gated"}
                stateLabel={liveBankSyncPublic ? "Live" : "Coming"}
              />
              <GateRow
                label="Bitcoin pay (BTCPay)"
                detail={
                  btcPayPublic
                    ? "Live for SaaS plans"
                    : "In progress: omit from campaigns"
                }
                state={btcPayPublic ? "live" : "gated"}
                stateLabel={btcPayPublic ? "Live" : "In progress"}
              />
            </dl>
          </CardContent>
        </Card>

        <Card className="flex flex-col border-[var(--ops-border)] bg-[var(--ops-panel)]">
          <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-2">
            <div className="min-w-0 space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarClock
                  className="size-4 text-[var(--ops-muted)]"
                  aria-hidden
                />
                Publishing cadence &amp; studio
              </CardTitle>
              <CardDescription>
                Read-only Postiz monitor against weekly volume caps.
              </CardDescription>
            </div>
            {pulse?.postiz ? <PostizStatusPill postiz={pulse.postiz} /> : null}
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between gap-4">
            <PostizCadenceBody postiz={pulse?.postiz ?? null} />

            <div className="space-y-2 border-t border-[var(--ops-border)] pt-3">
              <p className="text-xs font-medium text-[var(--ops-muted)]">
                Studio shortcuts
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/ops/demo"
                  className={buttonVariants({ size: "sm", variant: "outline" })}
                >
                  Demo tenants
                </Link>
                <a
                  href="https://brand.westara.io"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ size: "sm", variant: "outline" })}
                >
                  Brand book
                </a>
                <Link
                  href="/ops/billing"
                  className={buttonVariants({ size: "sm", variant: "outline" })}
                >
                  Grants &amp; refs
                </Link>
                <Link
                  href="/ops/funnel"
                  className={buttonVariants({ size: "sm", variant: "outline" })}
                >
                  Funnel
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Band 3 — Daily Studio Tools side by side (UTM builder + Copy kill-test) */}
      <div className="grid gap-4 xl:grid-cols-2">
        <OpsMarketingUtmBuilderCard />
        <OpsMarketingCopyLintCard
          liveBankSyncPublic={liveBankSyncPublic}
          btcPayPublic={btcPayPublic}
        />
      </div>

      {/* Band 4 — Live on Product Surfaces */}
      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity
                className="size-4 text-[var(--ops-muted)]"
                aria-hidden
              />
              Live on surface
            </CardTitle>
            <CardDescription>
              What tenants hit for the selected audience. Drafts and ended
              windows are not shown.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              aria-label="Surface health audience"
              className="w-full min-w-0 sm:w-auto sm:min-w-[14rem] [&_.captain-segmented-item__label]:whitespace-nowrap"
              value={surfaceAudience}
              onChange={setSurfaceAudience}
              options={[
                { value: "all", label: "All" },
                { value: "free", label: "Free" },
                { value: "solo", label: "Solo" },
              ]}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onNavigateTab("campaigns")}
            >
              Manage in-app promos
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-[var(--ops-muted)]">Loading…</p>
          ) : (
            <OpsTableFrame>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Surface</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Promo campaign</TableHead>
                    <TableHead>Offer</TableHead>
                    <TableHead>Promo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {surfaceHealth.map((row) => (
                    <TableRow key={row.surface}>
                      <TableCell data-label="Surface" className="font-medium">
                        {row.label}
                      </TableCell>
                      <TableCell data-label="Status">
                        {row.live ? (
                          <GtmStatusPill status="live" label="Live" />
                        ) : (
                          <GtmStatusPill status="draft" label="Off" />
                        )}
                      </TableCell>
                      <TableCell
                        data-label="Promo campaign"
                        className="text-sm"
                      >
                        {row.primaryCampaignName ? (
                          <div className="space-y-0.5">
                            <p>{row.primaryCampaignName}</p>
                            <p className="break-all font-mono text-xs text-[var(--ops-muted)]">
                              {row.primaryCampaignSlug}
                              {row.campaignCount > 1
                                ? ` · +${row.campaignCount - 1}`
                                : ""}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[var(--ops-muted)]">–</span>
                        )}
                      </TableCell>
                      <TableCell
                        data-label="Offer"
                        className="break-all font-mono text-xs text-[var(--ops-muted)]"
                      >
                        {row.offerSlug ?? "–"}
                        {row.planId ? (
                          <span className="mt-0.5 block font-sans text-xs">
                            {planLabel(row.planId)}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell data-label="Promo" className="text-sm">
                        {row.promoCode ? (
                          <span className="font-mono font-medium">
                            {row.promoCode}
                          </span>
                        ) : row.stripeCouponId ? (
                          <span className="font-mono text-[var(--ops-muted)]">
                            coupon set
                          </span>
                        ) : (
                          <span className="text-[var(--ops-muted)]">–</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </OpsTableFrame>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function PulseTile({
  label,
  value,
  delta,
}: {
  label: string;
  value: string;
  delta: DeltaInfo;
}) {
  return (
    <div className="rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)]/40 px-3 py-2.5">
      <p className="text-xs text-[var(--ops-muted)]">{label}</p>
      <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[var(--ops-fg)]">
        {value}
      </p>
      <p
        className={cn(
          "mt-0.5 font-mono text-xs tabular-nums",
          delta.tone === "positive" && "text-emerald-600 dark:text-emerald-400",
          delta.tone === "negative" && "text-amber-600 dark:text-amber-400",
          delta.tone === "neutral" && "text-[var(--ops-muted)]",
        )}
      >
        {delta.text}
      </p>
    </div>
  );
}

function GateRow({
  label,
  detail,
  state,
  stateLabel,
}: {
  label: string;
  detail: string;
  state: "live" | "gated";
  stateLabel: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-1 last:pb-0">
      <div className="min-w-0">
        <dt className="font-medium text-[var(--ops-fg)]">{label}</dt>
        <dd className="text-xs text-[var(--ops-muted)]">{detail}</dd>
      </div>
      <span
        className={cn(
          "inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
          state === "live"
            ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            : "border-[var(--ops-border)] bg-[var(--ops-bg)]/50 text-[var(--ops-muted)]",
        )}
      >
        {state === "live" ? (
          <CheckCircle2 className="size-3" aria-hidden />
        ) : (
          <CircleDashed className="size-3" aria-hidden />
        )}
        {stateLabel}
      </span>
    </div>
  );
}

function PostizStatusPill({ postiz }: { postiz: PostizOpsSnapshot }) {
  if (postiz.status === "ok") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="size-3" aria-hidden />
        Connected
      </span>
    );
  }
  if (postiz.status === "warn") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
        <AlertTriangle className="size-3" aria-hidden />
        {postiz.failedCount > 0 ? `${postiz.failedCount} failed` : "Over cap"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ops-border)] px-2.5 py-0.5 text-xs text-[var(--ops-muted)]">
      <CircleDashed className="size-3" aria-hidden />
      {postiz.status === "unavailable" ? "Unavailable" : "Optional"}
    </span>
  );
}

function PostizCadenceBody({ postiz }: { postiz: PostizOpsSnapshot | null }) {
  if (!postiz || postiz.status === "unconfigured") {
    return (
      <div className="space-y-2 rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)]/40 px-3 py-2.5 text-xs text-[var(--ops-muted)]">
        <p className="font-medium text-[var(--ops-fg)]">
          Postiz not connected yet
        </p>
        <p className="leading-relaxed">
          Set <code className="font-mono">POSTIZ_BASE_URL</code> and{" "}
          <code className="font-mono">POSTIZ_API_KEY</code> to show weekly
          published counts vs. volume caps (X 5 · YT 2 · LI 2 · IG 3 · FB 1) and
          alert on failed publish jobs.
        </p>
      </div>
    );
  }

  if (postiz.status === "unavailable") {
    return (
      <p className="rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5 text-xs text-[var(--ops-fg)]">
        {postiz.note}
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <OpsMetricChip>
          Published · {postiz.publishedThisWeekTotal}
        </OpsMetricChip>
        <OpsMetricChip>
          Scheduled 7d · {postiz.scheduledNext7dTotal}
        </OpsMetricChip>
        {postiz.failedCount > 0 ? (
          <OpsMetricChip className="border-red-500/35 text-red-600 dark:text-red-400">
            Failed · {postiz.failedCount}
          </OpsMetricChip>
        ) : null}
        {postiz.dashboardUrl ? (
          <a
            href={postiz.dashboardUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="captain-focus-ring ml-auto inline-flex items-center gap-1 font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
          >
            Open Postiz
            <ArrowUpRight className="size-3" aria-hidden />
          </a>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {postiz.channels.map((ch) => {
          const over = ch.publishedThisWeek > ch.weeklyCap;
          return (
            <div
              key={ch.channel}
              className={cn(
                "rounded-lg border px-2.5 py-2 text-xs",
                over
                  ? "border-amber-500/40 bg-amber-500/5"
                  : "border-[var(--ops-border)] bg-[var(--ops-bg)]/40",
              )}
            >
              <p className="text-[var(--ops-muted)]">{ch.label}</p>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[var(--ops-fg)]">
                {ch.publishedThisWeek}/{ch.weeklyCap}
              </p>
              <p className="font-mono text-[11px] text-[var(--ops-muted)]">
                +{ch.scheduledNext7d} queued
              </p>
            </div>
          );
        })}
      </div>

      {postiz.note ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          {postiz.note}
        </p>
      ) : null}
    </div>
  );
}
