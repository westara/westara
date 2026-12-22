"use client";

import { useEffect } from "react";

import { writeBridgeHomeCookie } from "@/lib/captain/bridge/bridge-home-client";
import {
  BRIDGE_HOME_LAST_COOKIE,
  type BridgeDashboard,
} from "@/lib/captain/bridge/bridge-home-shared";

/**
 * Remembers on this device which Übersicht dashboard was opened last, so
 * `/bridge` (login, the app icon) and the phone tab and logo links open it
 * next time.
 */
export function BridgeHomeMemory({
  dashboard,
}: {
  dashboard: BridgeDashboard;
}) {
  useEffect(() => {
    writeBridgeHomeCookie(BRIDGE_HOME_LAST_COOKIE, dashboard);
  }, [dashboard]);
  return null;
}
