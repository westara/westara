/**
 * Übersicht (2026-12-21): no page of its own any more. „Übersicht“
 * is the sidebar group and the first phone tab; `/bridge` stays the home
 * address (login, the app icon, every old link) and opens one of its two
 * dashboards, which now carry the setup, notices and empty states too:
 * Haushalt in household focus, Vermögen in portfolio focus, otherwise the
 * one pinned on this device (Einstellungen → Startseite), else the one
 * used last here, else Vermögen. The query (`?person=`, `?setup=1`) stays.
 */

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { getSession } from "@/lib/auth/session";
import {
  BRIDGE_HOME_LAST_COOKIE,
  BRIDGE_HOME_PIN_COOKIE,
  bridgeHomeHref,
  resolveBridgeHome,
} from "@/lib/captain/bridge/bridge-home-shared";
import { getCaptainFocus } from "@/lib/captain/profile/user-settings";

export default async function BridgePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const [focus, jar, params] = await Promise.all([
    getCaptainFocus(userId),
    cookies(),
    searchParams,
  ]);
  const dashboard = resolveBridgeHome({
    focus,
    pinned: jar.get(BRIDGE_HOME_PIN_COOKIE)?.value,
    last: jar.get(BRIDGE_HOME_LAST_COOKIE)?.value,
  });
  redirect(bridgeHomeHref(dashboard, params));
}
