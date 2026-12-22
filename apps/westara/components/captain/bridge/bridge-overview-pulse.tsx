"use client";

import { type ReactNode, useEffect, useState } from "react";

import { FAMILY_WEALTH_LIVE_MOMENT_PULSE_EVENT } from "@/lib/captain/core/family-wealth-live-moment-shared";
import { cn } from "@/lib/utils";

type BridgeOverviewPulseProps = {
  children: ReactNode;
  className?: string;
};

/** Wraps Bridge KPI overview — gentle gold pulse when first-run moment fires. */
export function BridgeOverviewPulse({
  children,
  className,
}: BridgeOverviewPulseProps) {
  const [pulsing, setPulsing] = useState(false);

  useEffect(() => {
    let clearTimer: (() => void) | undefined;
    const onPulse = () => {
      clearTimer?.();
      setPulsing(true);
      const timer = window.setTimeout(() => setPulsing(false), 4200);
      clearTimer = () => window.clearTimeout(timer);
    };

    window.addEventListener(FAMILY_WEALTH_LIVE_MOMENT_PULSE_EVENT, onPulse);
    return () => {
      window.removeEventListener(
        FAMILY_WEALTH_LIVE_MOMENT_PULSE_EVENT,
        onPulse,
      );
      clearTimer?.();
    };
  }, []);

  return (
    <div
      data-family-wealth-overview
      className={cn(
        "bridge-overview-pulse",
        pulsing && "bridge-overview-pulse--active",
        className,
      )}
    >
      {children}
    </div>
  );
}
