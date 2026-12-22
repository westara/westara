import "server-only";

import { etoroConnectPaceMsFromEnv } from "@/lib/captain/etoro-connect/etoro-connect-shared";
import {
  policyLiveConnectNewConnects,
  policyLiveConnectSync,
} from "@/lib/ops/platform-policy";

/** Paste Read keys / new connect. Existing links still list when this is false. */
export function isEtoroConnectNewConnectsEnabled(): boolean {
  return policyLiveConnectNewConnects("etoro");
}

/** Holen + daily cron. Disconnect stays a captain action either way. */
export function isEtoroConnectSyncEnabled(): boolean {
  return policyLiveConnectSync("etoro");
}

/**
 * New connects (paste keys). Prefer the split helpers for Holen vs connect.
 */
export function isEtoroConnectEnabled(): boolean {
  return isEtoroConnectNewConnectsEnabled();
}

export function etoroConnectSyncBudgetMs(): number {
  const n = Number(process.env.ETORO_CONNECT_SYNC_BUDGET_MS ?? "100000");
  return Number.isFinite(n) && n >= 10_000 ? Math.floor(n) : 100_000;
}

export function etoroConnectMaxPerUser(): number {
  const n = Number(process.env.ETORO_CONNECT_MAX_ACCOUNTS_PER_USER ?? "5");
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 5;
}

export function etoroConnectPaceMs(): number {
  return etoroConnectPaceMsFromEnv(process.env.ETORO_CONNECT_PACE_MS);
}
