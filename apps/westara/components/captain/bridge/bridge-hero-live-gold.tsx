"use client";

import { type ComponentProps, useEffect } from "react";

import { usePublishBridgeDisplayedWealth } from "@/components/captain/bridge/bridge-displayed-wealth";
import { BridgeKpiSection } from "@/components/captain/bridge/bridge-kpi-section";
import { useBridgeHeroLiveGold } from "@/hooks/use-bridge-hero-live-gold";
import type { BridgeKpiData } from "@/lib/captain/bridge/bridge-shared";

type BridgeHeroLiveGoldProps = {
  data: BridgeKpiData;
  /** Bar-stats gold is household All — skip overlay on Me / person. */
  enabled?: boolean;
} & Omit<ComponentProps<typeof BridgeKpiSection>, "data">;

export function BridgeHeroLiveGold({
  data,
  enabled = true,
  ...rest
}: BridgeHeroLiveGoldProps) {
  const live = useBridgeHeroLiveGold(
    {
      totalAum: data.totalAum,
      dayChange: data.dayChange,
      dayChangePct: data.dayChangePct,
    },
    enabled,
  );
  const merged: BridgeKpiData = live
    ? {
        ...data,
        totalAum: live.totalAum,
        dayChange: live.dayChange,
        dayChangePct: live.dayChangePct,
      }
    : data;
  const publish = usePublishBridgeDisplayedWealth();
  useEffect(() => {
    publish?.(merged.totalAum);
  }, [merged.totalAum, publish]);
  return <BridgeKpiSection data={merged} {...rest} />;
}
