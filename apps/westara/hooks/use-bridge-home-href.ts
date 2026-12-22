"use client";

import { useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";

import {
  readBridgeHomeCookieServerSnapshot,
  readBridgeHomeCookieSnapshot,
  subscribeBridgeHomeCookies,
} from "@/lib/captain/bridge/bridge-home-client";
import { bridgeHomeLinkHref } from "@/lib/captain/bridge/bridge-home-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

/** The browser's cookie line; null in the server render and on hydration. */
export function useBridgeHomeCookie(): string | null {
  return useSyncExternalStore<string | null>(
    subscribeBridgeHomeCookies,
    readBridgeHomeCookieSnapshot,
    readBridgeHomeCookieServerSnapshot,
  );
}

/**
 * Übersicht's address on this device: the dashboard `/bridge` would open,
 * with the current `?person=`. Phone tab, logos and phone Back link there.
 */
export function useBridgeHomeHref(): string {
  const { focus } = useCaptainFocus();
  const person = useSearchParams().get("person");
  const cookie = useBridgeHomeCookie();
  return bridgeHomeLinkHref({ focus, cookie, person });
}
