"use client";

import { useQuery, type useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type RecommendMenuFigure as RecommendMenuFigureValue,
  recommendMenuFigure,
} from "@/lib/captain/referral/recommend-status-shared";

/** Prefix for referral menu figure queries — always include userId as the next segment. */
export const REFERRAL_MENU_FIGURE_QUERY_ROOT =
  "captain-referral-menu-figure" as const;

export function referralMenuFigureQueryKey(userId: string) {
  return [REFERRAL_MENU_FIGURE_QUERY_ROOT, userId] as const;
}

/** Remove every cached referral menu figure (sign-out). */
export function clearAllReferralMenuFigureQueries(
  queryClient: ReturnType<typeof useQueryClient>,
): void {
  queryClient.removeQueries({ queryKey: [REFERRAL_MENU_FIGURE_QUERY_ROOT] });
}

type ShareResponse = {
  ok: true;
  share: {
    rewardPending?: boolean;
    reward?: { monthsGranted: number } | null;
  };
};

/**
 * Months on the profile-menu row. Fetches lazily on menu open and caches per
 * user so repeat opens do not refetch or pop in again. A zero stays off the row.
 */
export function RecommendMenuFigure({
  active,
  userId = null,
}: {
  active: boolean;
  /** Scopes React Query cache (must not leak across accounts). */
  userId?: string | null;
}) {
  const t = useTranslations("pages.recommend");
  const scopeId = userId?.trim() || "anonymous";

  const { data: figure } = useQuery<RecommendMenuFigureValue>({
    queryKey: referralMenuFigureQueryKey(scopeId),
    queryFn: async () => {
      const body = await captainFetchJson<ShareResponse>("/api/referral");
      const share = body.share;
      return recommendMenuFigure({
        rewardsEnabled: share.reward != null || share.rewardPending === true,
        pending: share.rewardPending === true,
        monthsGranted: share.reward?.monthsGranted,
      });
    },
    enabled: active,
    staleTime: 5 * 60_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    // Optional menu chrome — fail quietly without retrying /api/referral.
    retry: false,
  });

  if (!figure) return null;

  const label =
    figure.kind === "pending"
      ? t("menuPending")
      : t("menuMonths", { count: figure.months });

  return (
    <span
      className="ms-auto shrink-0 font-mono text-sm tabular-nums text-muted-foreground"
      data-testid="recommend-menu-figure"
    >
      {label}
    </span>
  );
}
