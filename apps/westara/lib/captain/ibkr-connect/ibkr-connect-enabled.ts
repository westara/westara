import "server-only";

import {
  policyLiveConnectNewConnects,
  policyLiveConnectSync,
} from "@/lib/ops/platform-policy";

export function isIbkrConnectNewConnectsEnabled(): boolean {
  return policyLiveConnectNewConnects("ibkr");
}

export function isIbkrConnectSyncEnabled(): boolean {
  return policyLiveConnectSync("ibkr");
}

export function isIbkrConnectEnabled(): boolean {
  return isIbkrConnectNewConnectsEnabled();
}

export function ibkrConnectSyncBudgetMs(): number {
  const n = Number(process.env.IBKR_CONNECT_SYNC_BUDGET_MS ?? "100000");
  return Number.isFinite(n) && n >= 10_000 ? Math.floor(n) : 100_000;
}

export function ibkrConnectMaxPerUser(): number {
  const n = Number(process.env.IBKR_CONNECT_MAX_ACCOUNTS_PER_USER ?? "5");
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 5;
}
