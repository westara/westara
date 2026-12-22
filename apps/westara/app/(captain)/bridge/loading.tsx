"use client";

import { usePathname } from "next/navigation";

import {
  BridgeHouseholdDashboardSkeleton,
  BridgeWealthDashboardSkeleton,
  CaptainPageLoadingShell,
} from "@/components/captain/captain-loading-skeletons";
import { useBridgeHomeCookie } from "@/hooks/use-bridge-home-href";
import { bridgeLoadingDashboard } from "@/lib/captain/bridge/bridge-home-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

/**
 * Sync only — never await here.
 * An async loading UI suspends and bubbles to `(captain)/loading.tsx`,
 * then this skeleton replaces it → double flicker.
 *
 * Übersicht's only loading state (2026-12-22). Next wraps each child of
 * `bridge/` (Vermögen, Haushalt, the `/bridge` redirect) in a fresh boundary
 * with this file, and a prefetch stops at the first one. A second
 * `loading.tsx` inside a dashboard would paint after this one, so there is
 * none: this draws the skeleton of the dashboard in the address, or of the
 * one `/bridge` is about to open, shaped like its page.
 */
export default function BridgeLoading() {
  const pathname = usePathname();
  const { focus } = useCaptainFocus();
  const cookie = useBridgeHomeCookie();
  const dashboard = bridgeLoadingDashboard({ pathname, focus, cookie });
  return (
    <CaptainPageLoadingShell
      wealth
      greeting
      actionCount={1}
      className="bridge-dashboard-shell"
    >
      {dashboard === "household" ? (
        <BridgeHouseholdDashboardSkeleton />
      ) : (
        <BridgeWealthDashboardSkeleton />
      )}
    </CaptainPageLoadingShell>
  );
}
