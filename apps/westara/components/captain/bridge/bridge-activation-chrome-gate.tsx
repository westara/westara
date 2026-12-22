"use client";

import type { ReactNode } from "react";

import { useBridgeMorningStory } from "@/providers/bridge-morning-story-provider";

type BridgeActivationChromeGateProps = {
  /** When true, hide children while the day-0 activation checklist is up. */
  hideEmptyChrome: boolean;
  children: ReactNode;
};

/**
 * Hides empty dashboard shells while day-0 setup still has open product work.
 * Driven by the server-computed `hideEmptyChrome` flag (open steps + no fleet),
 * not only by whether the checklist accordion is currently visible — so a
 * dismissed or late-hydrating checklist cannot leave the investment empty state
 * as the primary first-run surface.
 */
export function BridgeActivationChromeGate({
  hideEmptyChrome,
  children,
}: BridgeActivationChromeGateProps) {
  // Keep morning-story subscription so gate re-renders with setup progress;
  // visibility of empty chrome is intentionally server-open-steps based.
  useBridgeMorningStory();

  if (hideEmptyChrome) {
    return null;
  }

  return <>{children}</>;
}
