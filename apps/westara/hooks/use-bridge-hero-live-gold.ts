"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useCaptainBarStats } from "@/hooks/use-captain-bar-stats";
import {
  type BridgeHeroPaintedGold,
  bridgeHeroLiveRefreshPair,
  decideBridgeHeroLiveGold,
  goldTotalCents,
  readBridgeHeroLiveBarStats,
  resolveBridgeHeroLiveOverlay,
  shouldRefetchBridgeHeroLiveGold,
} from "@/lib/captain/bridge/bridge-hero-live-gold-shared";

/** One router.refresh per painted+live pair — survives Strict Mode remount. */
let lastBridgeHeroPageRefreshPair: string | null = null;

/**
 * Seed from the RSC snapshot. After mount / visibility / focus / pageshow,
 * refetch bar-stats and overlay gold only when the total actually changed.
 */
export function useBridgeHeroLiveGold(
  painted: BridgeHeroPaintedGold,
  enabled: boolean,
): BridgeHeroPaintedGold | null {
  const router = useRouter();
  const { refetch, data } = useCaptainBarStats(enabled);
  const lastRefetchMsRef = useRef<number | null>(null);
  const paintedRef = useRef(painted);
  const [baselinePaintedCents, setBaselinePaintedCents] = useState<
    number | null
  >(null);

  if (!enabled && baselinePaintedCents != null) {
    setBaselinePaintedCents(null);
  }

  useEffect(() => {
    paintedRef.current = {
      totalAum: painted.totalAum,
      dayChange: painted.dayChange,
      dayChangePct: painted.dayChangePct,
    };
  }, [painted.totalAum, painted.dayChange, painted.dayChangePct]);

  useEffect(() => {
    if (!enabled) {
      lastBridgeHeroPageRefreshPair = null;
      return;
    }

    let cancelled = false;

    const refetchIfDue = () => {
      if (cancelled) return;
      const nowMs = Date.now();
      if (
        !shouldRefetchBridgeHeroLiveGold({
          nowMs,
          lastRefetchMs: lastRefetchMsRef.current,
          documentHidden: document.hidden,
        })
      ) {
        return;
      }
      lastRefetchMsRef.current = nowMs;
      void refetch().then((result) => {
        if (cancelled) return;
        const live = readBridgeHeroLiveBarStats(result.data);
        setBaselinePaintedCents(goldTotalCents(paintedRef.current.totalAum));
        const decision = decideBridgeHeroLiveGold({
          paintedTotal: paintedRef.current.totalAum,
          liveTotal: live?.totalAum,
        });
        if (!decision.refreshPage || !live) return;
        const pair = bridgeHeroLiveRefreshPair(
          paintedRef.current.totalAum,
          live.totalAum,
        );
        if (lastBridgeHeroPageRefreshPair === pair) return;
        lastBridgeHeroPageRefreshPair = pair;
        router.refresh();
      });
    };

    refetchIfDue();

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      refetchIfDue();
    };
    const onFocus = () => {
      refetchIfDue();
    };
    const onPageShow = (_event: PageTransitionEvent) => {
      refetchIfDue();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onPageShow);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [enabled, refetch, router]);

  const live = enabled ? readBridgeHeroLiveBarStats(data) : null;
  return resolveBridgeHeroLiveOverlay({
    enabled,
    painted,
    live,
    baselinePaintedCents,
  });
}
