import "server-only";

import {
  policyLiveConnectNewConnects,
  policyLiveConnectSync,
} from "@/lib/ops/platform-policy";

/** New Connect-Webview. Existing links still list when this is false. */
export function isWealthapiConnectNewConnectsEnabled(): boolean {
  return policyLiveConnectNewConnects("wealthapi");
}

/** Holen + daily cron. Disconnect stays a captain action either way. */
export function isWealthapiConnectSyncEnabled(): boolean {
  return policyLiveConnectSync("wealthapi");
}

export function isWealthapiConnectEnabled(): boolean {
  return isWealthapiConnectNewConnectsEnabled();
}

export function wealthapiConnectMaxPerUser(): number {
  const n = Number(process.env.WEALTHAPI_CONNECT_MAX_ACCOUNTS_PER_USER ?? "5");
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 5;
}

export function wealthapiConnectSyncBudgetMs(): number {
  const n = Number(process.env.WEALTHAPI_CONNECT_SYNC_BUDGET_MS ?? "100000");
  return Number.isFinite(n) && n >= 10_000 ? Math.floor(n) : 100_000;
}
