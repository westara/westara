"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Plus } from "lucide-react";
import { useState } from "react";
import {
  emptyOfferForm,
  Field,
  formToOfferPayload,
  GtmStatusPill,
  maskPrice,
  type OfferFormState,
  OfferPreviewCard,
  OPS_GTM_QUERY_KEY,
  offerToForm,
  planLabel,
} from "@/components/ops/marketing-gtm-ui-shared";
import {
  OpsDetailSheet,
  OpsSheetActions,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { OpsMetricChip } from "@/components/ops/ops-status";
import {
  OpsTableEmptyRow,
  OpsTableFrame,
} from "@/components/ops/ops-table-frame";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type BillingOfferRow,
  GTM_OFFER_BADGES,
  GTM_OFFER_INTERVALS,
  type GtmOfferBadge,
  type GtmOfferInterval,
  type GtmPaidPlanId,
  type GtmWorkspaceSnapshot,
  normalizeSlug,
  offerBadgeLabel,
  offerStatusLabel,
} from "@/lib/billing/gtm-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type Props = {
  data: GtmWorkspaceSnapshot | undefined;
  isLoading: boolean;
};

export function OpsMarketingOffersPanel({ data, isLoading }: Props) {
  const queryClient = useQueryClient();
  const canManage = data?.capabilities.canManage ?? false;
  const canPublish = data?.capabilities.canPublish ?? false;

  const [offerSheetOpen, setOfferSheetOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState<BillingOfferRow | null>(
    null,
  );
  const [offerForm, setOfferForm] = useState<OfferFormState>(emptyOfferForm);

  const openCreateOffer = () => {
    setEditingOffer(null);
    setOfferForm(emptyOfferForm());
    setOfferSheetOpen(true);
  };

  const openEditOffer = (offer: BillingOfferRow) => {
    setEditingOffer(offer);
    setOfferForm(offerToForm(offer));
    setOfferSheetOpen(true);
  };

  const saveOffer = useMutation({
    mutationFn: async () => {
      const payload = formToOfferPayload(offerForm);
      const path = editingOffer
        ? `/api/ops/billing/gtm/offers/${editingOffer.id}`
        : "/api/ops/billing/gtm/offers";
      const method = editingOffer ? "PATCH" : "POST";
      return captainFetchJson(path, {
        method,
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      toast.success(editingOffer ? "Offer saved" : "Offer draft created");
      setOfferSheetOpen(false);
      void queryClient.invalidateQueries({ queryKey: OPS_GTM_QUERY_KEY });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const setOfferStatusMut = useMutation({
    mutationFn: async (input: { offerId: string; status: string }) => {
      await captainFetchJson(`/api/ops/billing/gtm/offers/${input.offerId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: input.status }),
      });
    },
    onSuccess: () => {
      toast.success("Offer status updated");
      void queryClient.invalidateQueries({ queryKey: OPS_GTM_QUERY_KEY });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <>
      <div className="space-y-6">
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-medium text-[var(--ops-fg)]">
              Plan ladder
            </h2>
            <p className="mt-0.5 max-w-2xl text-xs text-[var(--ops-muted)]">
              Read-only Free → Solo → Family from product code. Display prices
              come from live offers (or env fallback) — amounts are charged by
              Stripe, never invented here.
            </p>
          </div>
          <div className="grid gap-3 lg:grid-cols-3">
            {(data?.catalog ?? []).map((card) => (
              <Card
                key={card.planId}
                className={cn(
                  "border-[var(--ops-border)]",
                  card.recommended &&
                    "border-[var(--ops-accent)]/35 shadow-[0_0_0_1px_color-mix(in_srgb,var(--ops-accent)_20%,transparent)]",
                )}
              >
                <CardHeader className="space-y-2 pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{card.label}</CardTitle>
                      <CardDescription>{card.role}</CardDescription>
                    </div>
                    {card.recommended ? (
                      <OpsMetricChip className="border-[color-mix(in_srgb,var(--ops-accent)_35%,var(--ops-border))] text-[var(--ops-accent)]">
                        Hero
                      </OpsMetricChip>
                    ) : null}
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg border border-[var(--ops-border)] p-2.5">
                      <p className="text-[var(--ops-muted)]">Members</p>
                      <p className="mt-0.5 font-medium">{card.members}</p>
                    </div>
                    <div className="rounded-lg border border-[var(--ops-border)] p-2.5">
                      <p className="text-[var(--ops-muted)]">Investments</p>
                      <p className="mt-0.5 font-medium">{card.symbols}</p>
                    </div>
                  </div>
                  <ul className="space-y-1.5 text-xs text-[var(--ops-subtle)]">
                    {card.highlights.map((h) => (
                      <li key={h} className="flex gap-2">
                        <Check
                          className="mt-0.5 size-3 shrink-0 text-[var(--ops-accent)]"
                          aria-hidden
                        />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="space-y-1.5 border-t border-[var(--ops-border)] pt-3 text-xs">
                    <p className="text-[var(--ops-muted)]">Display price</p>
                    <p className="font-medium">
                      {card.liveOffer?.displayPriceEn ??
                        card.envDisplayLabel ??
                        "—"}
                    </p>
                    <p className="text-[var(--ops-muted)]">
                      Monthly SKU ·{" "}
                      <span className="font-mono">
                        {maskPrice(card.checkoutPriceIds.monthly)}
                      </span>
                    </p>
                    {card.liveOffer ? (
                      <GtmStatusPill
                        status={card.liveOffer.status}
                        label={`Offer: ${card.liveOffer.name}`}
                      />
                    ) : (
                      <OpsMetricChip>Env fallback</OpsMetricChip>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-medium text-[var(--ops-fg)]">Offers</h2>
            <p className="mt-0.5 max-w-xl text-xs text-[var(--ops-muted)]">
              Display copy, trial override, and Stripe price IDs. Draft freely;
              only super admins publish live.
            </p>
          </div>
          {canManage ? (
            <Button size="sm" className="gap-1.5" onClick={openCreateOffer}>
              <Plus className="size-3.5" aria-hidden />
              New offer
            </Button>
          ) : null}
        </div>

        <OpsTableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Offer</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Display</TableHead>
                <TableHead>Stripe</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-[var(--ops-muted)]">
                    Loading offers…
                  </TableCell>
                </TableRow>
              ) : null}
              {data?.offers.length === 0 ? (
                <OpsTableEmptyRow
                  colSpan={6}
                  message="No offers yet. Create a draft to seed Solo and Family presentation."
                />
              ) : null}
              {data?.offers.map((offer) => (
                <TableRow key={offer.id}>
                  <TableCell data-label="Offer">
                    <div className="space-y-0.5">
                      <p className="font-medium">{offer.name}</p>
                      <p className="break-all font-mono text-sm text-[var(--ops-muted)]">
                        {offer.slug}
                      </p>
                    </div>
                  </TableCell>
                  <TableCell data-label="Plan">
                    <div className="space-y-1">
                      <span>{planLabel(offer.planId)}</span>
                      {offer.badge ? (
                        <OpsMetricChip className="block w-fit">
                          {offerBadgeLabel(offer.badge)}
                        </OpsMetricChip>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell data-label="Display" className="text-sm">
                    {offer.displayPriceEn ?? offer.displayPriceDe ?? "—"}
                  </TableCell>
                  <TableCell
                    data-label="Stripe"
                    className="break-all font-mono text-sm text-[var(--ops-muted)]"
                  >
                    <div>{maskPrice(offer.stripePriceIdMonthly)}</div>
                    {offer.stripePriceIdYearly ? (
                      <div>{maskPrice(offer.stripePriceIdYearly)}</div>
                    ) : null}
                  </TableCell>
                  <TableCell data-label="Status">
                    <GtmStatusPill
                      status={offer.status}
                      label={offerStatusLabel(offer.status)}
                    />
                  </TableCell>
                  <TableCell data-label="Actions" className="text-right">
                    <div className="flex flex-wrap gap-2">
                      {canManage ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openEditOffer(offer)}
                        >
                          Edit
                        </Button>
                      ) : null}
                      {canPublish && offer.status !== "live" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={setOfferStatusMut.isPending}
                          onClick={() =>
                            setOfferStatusMut.mutate({
                              offerId: offer.id,
                              status: "live",
                            })
                          }
                        >
                          Publish
                        </Button>
                      ) : null}
                      {canManage && offer.status === "live" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={setOfferStatusMut.isPending}
                          onClick={() =>
                            setOfferStatusMut.mutate({
                              offerId: offer.id,
                              status: "archived",
                            })
                          }
                        >
                          Archive
                        </Button>
                      ) : null}
                      {canManage &&
                      offer.status !== "draft" &&
                      offer.status !== "live" ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={setOfferStatusMut.isPending}
                          onClick={() =>
                            setOfferStatusMut.mutate({
                              offerId: offer.id,
                              status: "draft",
                            })
                          }
                        >
                          To draft
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </OpsTableFrame>
      </div>

      <OpsDetailSheet
        open={offerSheetOpen}
        onOpenChange={setOfferSheetOpen}
        title={editingOffer ? "Edit offer" : "New offer"}
        description="Presentation + Stripe SKUs for Solo or Family. Publishing is separate and audited."
        size="xl"
        footer={
          canManage ? (
            <OpsSheetActions
              onCancel={() => setOfferSheetOpen(false)}
              confirmLabel={editingOffer ? "Save changes" : "Create draft"}
              onConfirm={() => saveOffer.mutate()}
              busy={saveOffer.isPending}
            />
          ) : null
        }
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <Field label="Name" htmlFor="offer-name">
              <Input
                id="offer-name"
                className="captain-input h-10"
                value={offerForm.name}
                onChange={(e) => {
                  const name = e.target.value;
                  setOfferForm((f) => ({
                    ...f,
                    name,
                    slug: f.slug || normalizeSlug(name),
                  }));
                }}
                placeholder="Family — launch 2026"
              />
            </Field>
            <Field
              label="Slug"
              htmlFor="offer-slug"
              hint="snake_case identifier"
            >
              <Input
                id="offer-slug"
                className="captain-input h-10 font-mono text-sm"
                value={offerForm.slug}
                onChange={(e) =>
                  setOfferForm((f) => ({
                    ...f,
                    slug: normalizeSlug(e.target.value),
                  }))
                }
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Plan">
                <select
                  className="captain-input h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={offerForm.planId}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      planId: e.target.value as GtmPaidPlanId,
                    }))
                  }
                >
                  <option value="saas_pro">Solo</option>
                  <option value="saas_family">Family</option>
                </select>
              </Field>
              <Field label="Interval">
                <select
                  className="captain-input h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={offerForm.interval}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      interval: e.target.value as GtmOfferInterval,
                    }))
                  }
                >
                  {GTM_OFFER_INTERVALS.map((i) => (
                    <option key={i} value={i}>
                      {i}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Monthly price ID"
                htmlFor="offer-price-mo"
                hint="Stripe price_… (optional if subs off)"
              >
                <Input
                  id="offer-price-mo"
                  className="captain-input h-10 font-mono text-xs"
                  value={offerForm.stripePriceIdMonthly}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      stripePriceIdMonthly: e.target.value,
                    }))
                  }
                  placeholder="price_…"
                />
              </Field>
              <Field label="Yearly price ID" htmlFor="offer-price-yr">
                <Input
                  id="offer-price-yr"
                  className="captain-input h-10 font-mono text-xs"
                  value={offerForm.stripePriceIdYearly}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      stripePriceIdYearly: e.target.value,
                    }))
                  }
                  placeholder="price_…"
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Display EN" htmlFor="offer-price-en">
                <Input
                  id="offer-price-en"
                  className="captain-input h-10"
                  value={offerForm.displayPriceEn}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      displayPriceEn: e.target.value,
                    }))
                  }
                  placeholder="€17.99/mo · €139/yr"
                />
              </Field>
              <Field label="Display DE" htmlFor="offer-price-de">
                <Input
                  id="offer-price-de"
                  className="captain-input h-10"
                  value={offerForm.displayPriceDe}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      displayPriceDe: e.target.value,
                    }))
                  }
                  placeholder="17,99 €/Mo. · 139 €/Jahr"
                />
              </Field>
            </div>
            <Field label="Benefit EN" htmlFor="offer-benefit-en">
              <Textarea
                id="offer-benefit-en"
                className="min-h-[72px] resize-y"
                value={offerForm.benefitLineEn}
                onChange={(e) =>
                  setOfferForm((f) => ({
                    ...f,
                    benefitLineEn: e.target.value,
                  }))
                }
              />
            </Field>
            <Field label="Benefit DE" htmlFor="offer-benefit-de">
              <Textarea
                id="offer-benefit-de"
                className="min-h-[72px] resize-y"
                value={offerForm.benefitLineDe}
                onChange={(e) =>
                  setOfferForm((f) => ({
                    ...f,
                    benefitLineDe: e.target.value,
                  }))
                }
              />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="CTA EN" htmlFor="offer-cta-en">
                <Input
                  id="offer-cta-en"
                  className="captain-input h-10"
                  value={offerForm.ctaLabelEn}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      ctaLabelEn: e.target.value,
                    }))
                  }
                />
              </Field>
              <Field label="CTA DE" htmlFor="offer-cta-de">
                <Input
                  id="offer-cta-de"
                  className="captain-input h-10"
                  value={offerForm.ctaLabelDe}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      ctaLabelDe: e.target.value,
                    }))
                  }
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Badge">
                <select
                  className="captain-input h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={offerForm.badge}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      badge: e.target.value as GtmOfferBadge | "",
                    }))
                  }
                >
                  <option value="">None</option>
                  {GTM_OFFER_BADGES.map((b) => (
                    <option key={b} value={b}>
                      {offerBadgeLabel(b)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Trial override" htmlFor="offer-trial">
                <Input
                  id="offer-trial"
                  className="captain-input h-10"
                  inputMode="numeric"
                  value={offerForm.trialDaysOverride}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      trialDaysOverride: e.target.value,
                    }))
                  }
                  placeholder="inherit"
                />
              </Field>
              <Field label="Sort" htmlFor="offer-sort">
                <Input
                  id="offer-sort"
                  className="captain-input h-10"
                  inputMode="numeric"
                  value={offerForm.sortOrder}
                  onChange={(e) =>
                    setOfferForm((f) => ({
                      ...f,
                      sortOrder: e.target.value,
                    }))
                  }
                />
              </Field>
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-[var(--ops-muted)]">
                Live preview
              </p>
              <OfferPreviewCard form={offerForm} />
            </div>
            <OpsSheetSummary>
              <OpsSheetMetaList>
                <OpsSheetMetaItem label="Visibility">
                  {offerForm.visibility}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Env Solo price">
                  <span className="font-mono text-xs">
                    {maskPrice(data?.env.proPriceId)}
                  </span>
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Env Family price">
                  <span className="font-mono text-xs">
                    {maskPrice(data?.env.familyPriceId)}
                  </span>
                </OpsSheetMetaItem>
              </OpsSheetMetaList>
            </OpsSheetSummary>
            <p className="text-xs leading-relaxed text-[var(--ops-muted)]">
              Create prices in the Stripe Dashboard first, then paste IDs here.
              Never invent euro amounts as chargeable values — Checkout always
              uses the Stripe Price object.
            </p>
          </div>
        </div>
      </OpsDetailSheet>
    </>
  );
}
