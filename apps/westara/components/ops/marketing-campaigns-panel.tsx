"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, Copy, Plus } from "lucide-react";
import { useState } from "react";
import {
  type CampaignFormState,
  campaignToForm,
  copyText,
  datetimeLocalDatePart,
  datetimeLocalTimePart,
  emptyCampaignForm,
  Field,
  formToCampaignPayload,
  GtmStatusPill,
  joinDatetimeLocal,
  OPS_GTM_QUERY_KEY,
  planLabel,
} from "@/components/ops/marketing-gtm-ui-shared";
import {
  OpsDetailSheet,
  OpsSheetActions,
} from "@/components/ops/ops-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsSelect } from "@/components/ops/ops-select";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type BillingCampaignRow,
  buildCampaignDeepLink,
  campaignAudienceLabel,
  campaignStatusLabel,
  campaignSurfaceLabel,
  GTM_CAMPAIGN_AUDIENCES,
  GTM_CAMPAIGN_SURFACES,
  type GtmCampaignAudience,
  type GtmWorkspaceSnapshot,
  normalizeSlug,
  offerStatusLabel,
} from "@/lib/billing/gtm-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

type Props = {
  data: GtmWorkspaceSnapshot | undefined;
  isLoading: boolean;
};

export function OpsMarketingCampaignsPanel({ data, isLoading }: Props) {
  const queryClient = useQueryClient();
  const canManage = data?.capabilities.canManage ?? false;
  const canPublish = data?.capabilities.canPublish ?? false;

  const [campaignSheetOpen, setCampaignSheetOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] =
    useState<BillingCampaignRow | null>(null);
  const [campaignForm, setCampaignForm] =
    useState<CampaignFormState>(emptyCampaignForm);

  const openCreateCampaign = () => {
    setEditingCampaign(null);
    const draft = emptyCampaignForm();
    if (data?.offers[0]) draft.offerIds = [data.offers[0].id];
    setCampaignForm(draft);
    setCampaignSheetOpen(true);
  };

  const openEditCampaign = (campaign: BillingCampaignRow) => {
    setEditingCampaign(campaign);
    setCampaignForm(campaignToForm(campaign));
    setCampaignSheetOpen(true);
  };

  const saveCampaign = useMutation({
    mutationFn: async () => {
      const payload = formToCampaignPayload(campaignForm);
      const path = editingCampaign
        ? `/api/ops/billing/gtm/campaigns/${editingCampaign.id}`
        : "/api/ops/billing/gtm/campaigns";
      const method = editingCampaign ? "PATCH" : "POST";
      return captainFetchJson(path, {
        method,
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      toast.success(
        editingCampaign ? "Campaign saved" : "Campaign draft created",
      );
      setCampaignSheetOpen(false);
      void queryClient.invalidateQueries({ queryKey: OPS_GTM_QUERY_KEY });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const setCampaignStatusMut = useMutation({
    mutationFn: async (input: { campaignId: string; status: string }) => {
      await captainFetchJson(
        `/api/ops/billing/gtm/campaigns/${input.campaignId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: input.status }),
        },
      );
    },
    onSuccess: () => {
      toast.success("Campaign status updated");
      void queryClient.invalidateQueries({ queryKey: OPS_GTM_QUERY_KEY });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-sm text-[var(--ops-muted)]">
            For external X, YouTube, LinkedIn, or Postiz links, use the UTM link
            builder on Live.
          </p>
          {canManage ? (
            <Button size="sm" className="gap-1.5" onClick={openCreateCampaign}>
              <Plus className="size-3.5" aria-hidden />
              New promo
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3">
          {isLoading ? (
            <p className="text-sm text-[var(--ops-muted)]">
              Loading campaigns…
            </p>
          ) : null}
          {data?.campaigns.length === 0 ? (
            <OpsEmptyState
              icon={CalendarRange}
              title="No in-app promos yet"
              message="Create a draft for partner nudge, Family launch, or trial experiments. Publish only when the offer is ready."
              action={
                canManage ? (
                  <Button size="sm" onClick={openCreateCampaign}>
                    Create first promo
                  </Button>
                ) : null
              }
            />
          ) : null}
          {data?.campaigns.map((campaign) => {
            const deepLink = buildCampaignDeepLink({
              // Stable origin for SSR + client (avoid typeof window branch).
              baseUrl:
                process.env.NEXT_PUBLIC_CAPTAIN_APP_URL?.replace(/\/$/, "") ||
                "https://app.westara.io",
              surface: campaign.surfaces[0] ?? "plans",
              utmCampaign: campaign.utmCampaign,
              promoCode: campaign.promoCode,
              offerSlug:
                data.offers.find((o) => campaign.offerIds.includes(o.id))
                  ?.slug ?? null,
            });
            return (
              <Card
                key={campaign.id}
                className="border-[var(--ops-border)] bg-[var(--ops-panel)]"
              >
                <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 space-y-0">
                  <div className="space-y-1">
                    <CardTitle className="text-base">{campaign.name}</CardTitle>
                    <CardDescription className="font-mono text-[11px]">
                      {campaign.slug}
                    </CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <GtmStatusPill
                      status={campaign.effectiveStatus}
                      label={campaignStatusLabel(campaign.effectiveStatus)}
                    />
                    {campaign.status !== campaign.effectiveStatus ? (
                      <OpsMetricChip>
                        stored: {campaignStatusLabel(campaign.status)}
                      </OpsMetricChip>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {campaign.hypothesis ? (
                    <p className="text-sm text-[var(--ops-subtle)]">
                      {campaign.hypothesis}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-[var(--ops-muted)]">
                    <span>
                      Window · {formatOpsWhen(campaign.startsAt)} →{" "}
                      {formatOpsWhen(campaign.endsAt)}
                    </span>
                    <span>
                      Audience · {campaignAudienceLabel(campaign.audience)}
                    </span>
                    {campaign.utmCampaign ? (
                      <span className="font-mono">
                        utm · {campaign.utmCampaign}
                      </span>
                    ) : null}
                    {campaign.promoCode ? (
                      <span>Promo · {campaign.promoCode}</span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {campaign.surfaces.map((s) => (
                      <OpsMetricChip key={s}>
                        {campaignSurfaceLabel(s)}
                      </OpsMetricChip>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--ops-border)] pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5"
                      title={deepLink}
                      onClick={() =>
                        void copyText(deepLink, "Deep link copied")
                      }
                    >
                      <Copy className="size-3.5" aria-hidden />
                      Copy deep link
                    </Button>
                    <code className="max-w-xs truncate rounded bg-[var(--ops-bg)]/50 px-2 py-1 font-mono text-xs text-[var(--ops-muted)]">
                      {deepLink.replace(/^https?:\/\/[^/]+/, "")}
                    </code>
                    {canManage ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => openEditCampaign(campaign)}
                      >
                        Edit
                      </Button>
                    ) : null}
                    {canPublish &&
                    campaign.effectiveStatus !== "live" &&
                    campaign.status !== "archived" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={setCampaignStatusMut.isPending}
                        onClick={() =>
                          setCampaignStatusMut.mutate({
                            campaignId: campaign.id,
                            status: "live",
                          })
                        }
                      >
                        Go live
                      </Button>
                    ) : null}
                    {canManage && campaign.status === "live" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={setCampaignStatusMut.isPending}
                        onClick={() =>
                          setCampaignStatusMut.mutate({
                            campaignId: campaign.id,
                            status: "ended",
                          })
                        }
                      >
                        End
                      </Button>
                    ) : null}
                    {canManage && campaign.status !== "archived" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={setCampaignStatusMut.isPending}
                        onClick={() =>
                          setCampaignStatusMut.mutate({
                            campaignId: campaign.id,
                            status: "archived",
                          })
                        }
                      >
                        Archive
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      <OpsDetailSheet
        open={campaignSheetOpen}
        onOpenChange={setCampaignSheetOpen}
        title={editingCampaign ? "Edit campaign" : "New campaign"}
        description="Time-boxed marketing process across product surfaces."
        size="xl"
        footer={
          canManage ? (
            <OpsSheetActions
              onCancel={() => setCampaignSheetOpen(false)}
              confirmLabel={editingCampaign ? "Save changes" : "Create draft"}
              onConfirm={() => saveCampaign.mutate()}
              busy={saveCampaign.isPending}
            />
          ) : null
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="camp-name">
              <Input
                id="camp-name"
                className="captain-input h-10"
                value={campaignForm.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setCampaignForm((f) => ({
                    ...f,
                    name,
                    slug: f.slug || normalizeSlug(name),
                    utmCampaign: f.utmCampaign || normalizeSlug(name),
                  }));
                }}
                placeholder="Family hero Q3"
              />
            </Field>
            <Field label="Slug" htmlFor="camp-slug">
              <Input
                id="camp-slug"
                className="captain-input h-10 font-mono text-sm"
                value={campaignForm.slug}
                onChange={(e) =>
                  setCampaignForm((f) => ({
                    ...f,
                    slug: normalizeSlug(e.target.value),
                  }))
                }
              />
            </Field>
          </div>
          <Field label="Hypothesis" htmlFor="camp-hyp">
            <Textarea
              id="camp-hyp"
              className="min-h-[72px]"
              value={campaignForm.hypothesis}
              onChange={(e) =>
                setCampaignForm((f) => ({
                  ...f,
                  hypothesis: e.target.value,
                }))
              }
              placeholder="Partner nudge → Family annual lifts conversion…"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Starts" htmlFor="camp-start">
              <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] gap-2">
                <LocaleDateInput
                  id="camp-start"
                  value={datetimeLocalDatePart(campaignForm.startsAt)}
                  onChange={(date) =>
                    setCampaignForm((f) => ({
                      ...f,
                      startsAt: joinDatetimeLocal(
                        date,
                        datetimeLocalTimePart(f.startsAt),
                      ),
                    }))
                  }
                  className="captain-input h-10"
                />
                <Input
                  id="camp-start-time"
                  type="time"
                  className="captain-input h-10"
                  value={datetimeLocalTimePart(campaignForm.startsAt)}
                  onChange={(event) =>
                    setCampaignForm((f) => ({
                      ...f,
                      startsAt: joinDatetimeLocal(
                        datetimeLocalDatePart(f.startsAt),
                        event.target.value,
                      ),
                    }))
                  }
                  aria-label="Start time"
                />
              </div>
            </Field>
            <Field label="Ends" htmlFor="camp-end">
              <div className="grid grid-cols-[minmax(0,1fr)_8.5rem] gap-2">
                <LocaleDateInput
                  id="camp-end"
                  value={datetimeLocalDatePart(campaignForm.endsAt)}
                  onChange={(date) =>
                    setCampaignForm((f) => ({
                      ...f,
                      endsAt: joinDatetimeLocal(
                        date,
                        datetimeLocalTimePart(f.endsAt),
                      ),
                    }))
                  }
                  className="captain-input h-10"
                />
                <Input
                  id="camp-end-time"
                  type="time"
                  className="captain-input h-10"
                  value={datetimeLocalTimePart(campaignForm.endsAt)}
                  onChange={(event) =>
                    setCampaignForm((f) => ({
                      ...f,
                      endsAt: joinDatetimeLocal(
                        datetimeLocalDatePart(f.endsAt),
                        event.target.value,
                      ),
                    }))
                  }
                  aria-label="End time"
                />
              </div>
            </Field>
          </div>
          <Field label="Surfaces" hint="Where this campaign may appear">
            <div className="flex flex-wrap gap-2">
              {GTM_CAMPAIGN_SURFACES.map((surface) => {
                const active = campaignForm.surfaces.includes(surface);
                return (
                  <button
                    key={surface}
                    type="button"
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs transition-colors duration-[var(--duration-captain-whisper)]",
                      active
                        ? "border-[var(--ops-accent)]/50 bg-[color-mix(in_srgb,var(--ops-accent)_14%,transparent)] text-[var(--ops-accent)]"
                        : "border-[var(--ops-border)] text-[var(--ops-muted)] hover:bg-[var(--ops-hover)]",
                    )}
                    onClick={() =>
                      setCampaignForm((f) => ({
                        ...f,
                        surfaces: active
                          ? f.surfaces.filter((s) => s !== surface)
                          : [...f.surfaces, surface],
                      }))
                    }
                  >
                    {campaignSurfaceLabel(surface)}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field
            label="Linked offers"
            hint="Optional — attach commercial offers"
          >
            <div className="flex flex-wrap gap-2">
              {(data?.offers ?? []).map((offer) => {
                const active = campaignForm.offerIds.includes(offer.id);
                return (
                  <button
                    key={offer.id}
                    type="button"
                    className={cn(
                      "rounded-lg border px-3 py-2 text-left text-xs transition-colors",
                      active
                        ? "border-[var(--ops-accent)]/50 bg-[color-mix(in_srgb,var(--ops-accent)_10%,transparent)]"
                        : "border-[var(--ops-border)] hover:bg-[var(--ops-hover)]",
                    )}
                    onClick={() =>
                      setCampaignForm((f) => ({
                        ...f,
                        offerIds: active
                          ? f.offerIds.filter((id) => id !== offer.id)
                          : [...f.offerIds, offer.id],
                      }))
                    }
                  >
                    <span className="font-medium">{offer.name}</span>
                    <span className="mt-0.5 block text-[var(--ops-muted)]">
                      {planLabel(offer.planId)} ·{" "}
                      {offerStatusLabel(offer.status)}
                    </span>
                  </button>
                );
              })}
              {(data?.offers.length ?? 0) === 0 ? (
                <p className="text-xs text-[var(--ops-muted)]">
                  Create an offer first to link it here.
                </p>
              ) : null}
            </div>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Audience" htmlFor="camp-audience">
              <OpsSelect<GtmCampaignAudience>
                id="camp-audience"
                className="w-full"
                value={campaignForm.audience}
                onValueChange={(audience) =>
                  setCampaignForm((f) => ({ ...f, audience }))
                }
                options={GTM_CAMPAIGN_AUDIENCES.map((a) => ({
                  value: a,
                  label: campaignAudienceLabel(a),
                }))}
              />
            </Field>
            <Field label="UTM campaign" htmlFor="camp-utm">
              <Input
                id="camp-utm"
                className="captain-input h-10 font-mono text-sm"
                value={campaignForm.utmCampaign}
                onChange={(e) =>
                  setCampaignForm((f) => ({
                    ...f,
                    utmCampaign: e.target.value,
                  }))
                }
              />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Promo code" htmlFor="camp-promo">
              <Input
                id="camp-promo"
                className="captain-input h-10"
                value={campaignForm.promoCode}
                onChange={(e) =>
                  setCampaignForm((f) => ({
                    ...f,
                    promoCode: e.target.value,
                  }))
                }
                placeholder="Optional customer-facing code"
              />
            </Field>
            <Field label="Stripe coupon ID" htmlFor="camp-coupon">
              <Input
                id="camp-coupon"
                className="captain-input h-10 font-mono text-xs"
                value={campaignForm.stripeCouponId}
                onChange={(e) =>
                  setCampaignForm((f) => ({
                    ...f,
                    stripeCouponId: e.target.value,
                  }))
                }
                placeholder="Optional coupon_… or promo id"
              />
            </Field>
          </div>
        </div>
      </OpsDetailSheet>
    </>
  );
}
