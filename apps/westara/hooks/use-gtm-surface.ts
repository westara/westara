"use client";

import { useQuery } from "@tanstack/react-query";

import type { GtmCampaignSurface } from "@/lib/billing/gtm-shared";
import type {
  GtmAudienceContext,
  GtmSurfacePresentation,
} from "@/lib/billing/gtm-surface-shared";

/**
 * Fetch the live GTM campaign/offer for a product surface.
 * Falls back to null (callers keep hard-coded defaults).
 */
export function useGtmSurface(
  surface: GtmCampaignSurface,
  audience?: GtmAudienceContext,
  enabled = true,
) {
  return useQuery({
    queryKey: [
      "gtm-surface",
      surface,
      audience?.planId ?? null,
      audience?.subscriptionStatus ?? null,
      audience?.memberCount ?? null,
      audience?.pendingInviteCount ?? null,
    ],
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<GtmSurfacePresentation | null> => {
      const params = new URLSearchParams({ surface });
      if (audience?.planId) params.set("planId", audience.planId);
      if (audience?.subscriptionStatus) {
        params.set("subscriptionStatus", audience.subscriptionStatus);
      }
      if (audience?.memberCount != null) {
        params.set("memberCount", String(audience.memberCount));
      }
      if (audience?.pendingInviteCount != null) {
        params.set("pendingInviteCount", String(audience.pendingInviteCount));
      }
      const res = await fetch(`/api/billing/gtm/surface?${params.toString()}`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        presentation?: GtmSurfacePresentation | null;
      };
      return data.presentation ?? null;
    },
  });
}
