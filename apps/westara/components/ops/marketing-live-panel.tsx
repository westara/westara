"use client";

import { Activity, Rocket } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  GtmStatusPill,
  HealthDot,
  planLabel,
} from "@/components/ops/marketing-gtm-ui-shared";
import { OpsMarketingNotesCard } from "@/components/ops/marketing-notes-card";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { Button } from "@/components/ui/button";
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
import type {
  GtmWorkspaceSnapshot,
  OpsMarketingPageTab,
} from "@/lib/billing/gtm-shared";
import { buildSurfaceHealthRows } from "@/lib/billing/gtm-surface-shared";

type Props = {
  data: GtmWorkspaceSnapshot | undefined;
  isLoading: boolean;
  onNavigateTab: (tab: OpsMarketingPageTab) => void;
};

export function OpsMarketingLivePanel({
  data,
  isLoading,
  onNavigateTab,
}: Props) {
  const router = useRouter();
  const [surfaceAudience, setSurfaceAudience] = useState<
    "all" | "free" | "solo"
  >("all");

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

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center gap-2">
              <HealthDot
                status={
                  data == null
                    ? "unknown"
                    : data.env.subscriptionsEnabled
                      ? "enabled"
                      : "disabled"
                }
                label={
                  data == null
                    ? "Unknown"
                    : data.env.subscriptionsEnabled
                      ? "On"
                      : "Standby"
                }
              />
              Subscriptions
            </CardDescription>
            <CardTitle className="text-base">
              {data?.env.subscriptionsEnabled ? "Enabled" : "Standby"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--ops-muted)]">
            Trial {data?.env.trialDays ?? "—"} days · Stripe{" "}
            {data?.env.stripeConfigured ? "configured" : "not set"}
          </CardContent>
        </Card>
        <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
          <CardHeader className="pb-2">
            <CardDescription>Live offers</CardDescription>
            <CardTitle className="text-base">
              {isLoading ? "…" : (stats?.liveOffers ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--ops-muted)]">
            Public price labels on /plans
          </CardContent>
        </Card>
        <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
          <CardHeader className="pb-2">
            <CardDescription>Active campaigns</CardDescription>
            <CardTitle className="text-base">
              {isLoading ? "…" : (stats?.liveCampaigns ?? 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--ops-muted)]">
            Within schedule window
          </CardContent>
        </Card>
        <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
          <CardHeader className="pb-2">
            <CardDescription>Surfaces live</CardDescription>
            <CardTitle className="text-base">
              {isLoading
                ? "…"
                : `${stats?.liveSurfaces ?? 0}/${stats?.surfaceTotal ?? 0}`}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-[var(--ops-muted)]">
            Product CTAs with active campaigns
          </CardContent>
        </Card>
      </div>

      <OpsMarketingNotesCard
        canPublish={data?.capabilities.canPublish === true}
      />

      <Card className="border-[var(--ops-border)]">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="size-4 text-[var(--ops-muted)]" />
              Live on surface
            </CardTitle>
            <CardDescription>
              What tenants hit for the selected audience. Drafts and ended
              windows stay quiet.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              aria-label="Surface health audience"
              className="w-full min-w-0 sm:w-auto sm:min-w-[14rem]"
              value={surfaceAudience}
              onChange={setSurfaceAudience}
              options={[
                { value: "all", label: "Everyone" },
                { value: "free", label: "Free" },
                { value: "solo", label: "Solo" },
              ]}
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigateTab("campaigns")}
            >
              Manage campaigns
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
                    <TableHead>Campaign</TableHead>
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
                          <GtmStatusPill status="draft" label="Quiet" />
                        )}
                      </TableCell>
                      <TableCell data-label="Campaign" className="text-sm">
                        {row.primaryCampaignName ? (
                          <div className="space-y-0.5">
                            <p>{row.primaryCampaignName}</p>
                            <p className="break-all font-mono text-sm text-[var(--ops-muted)]">
                              {row.primaryCampaignSlug}
                              {row.campaignCount > 1
                                ? ` · +${row.campaignCount - 1}`
                                : ""}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[var(--ops-muted)]">—</span>
                        )}
                      </TableCell>
                      <TableCell
                        data-label="Offer"
                        className="break-all font-mono text-sm text-[var(--ops-muted)]"
                      >
                        {row.offerSlug ?? "—"}
                        {row.planId ? (
                          <span className="mt-0.5 block">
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
                          <span className="text-[var(--ops-muted)]">—</span>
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

      <Card className="border-[var(--ops-border)]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Rocket className="size-4 text-[var(--ops-muted)]" />
            Operator playbook
          </CardTitle>
          <CardDescription>
            How pricing and campaigns move from idea to live — without editing
            env for every copy change.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "1",
                title: "Offers",
                body: "Draft presentation + Stripe price IDs. Plan ladder is read-only reference on Offers.",
              },
              {
                step: "2",
                title: "Campaigns",
                body: "Time-box surfaces, UTMs, and promo codes. Super admin publishes live.",
              },
              {
                step: "3",
                title: "Live",
                body: "Confirm surfaces and /plans show the right offer before traffic arrives.",
              },
              {
                step: "4",
                title: "Grants",
                body: "Comped Solo/Family for beta households — never fake a €0 Stripe price.",
              },
            ].map((item) => (
              <li
                key={item.step}
                className="rounded-xl border border-[var(--ops-border)] p-4"
              >
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ops-accent)]">
                  Step {item.step}
                </p>
                <p className="mt-1 text-sm font-medium">{item.title}</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ops-muted)]">
                  {item.body}
                </p>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigateTab("offers")}
            >
              Manage offers
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onNavigateTab("campaigns")}
            >
              Manage campaigns
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => router.push("/ops/billing")}
            >
              Open grants
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
