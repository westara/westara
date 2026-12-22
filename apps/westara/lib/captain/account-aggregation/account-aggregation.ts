import "server-only";

/**
 * Account aggregation capability — dispatches to a registered vendor adapter.
 * SaaS auto-registers finAPI / BANKSapi when their secrets are set.
 * Holen / connect look up the adapter by `connection.provider` — never "first".
 */

import {
  ACCOUNT_AGGREGATION_CONNECTS_PAUSED,
  ACCOUNT_AGGREGATION_NOT_CONFIGURED,
  ACCOUNT_AGGREGATION_SYNC_PAUSED,
  type AccountAggregationAdapter,
  type AggregationPhase1ProviderId,
  type AggregationProviderId,
  aggregationAutoSyncAllowed,
  isAggregationProviderId,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  createBanksapiAdapter,
  isBanksapiSecretsPresent,
} from "@/lib/captain/account-aggregation/banksapi-client";
import {
  createFinapiAdapter,
  isFinapiSecretsPresent,
} from "@/lib/captain/account-aggregation/finapi-client";
import {
  type LiveConnectProviderId,
  liveConnectCatalogForFamily,
} from "@/lib/captain/live-connect/live-connect-catalog-shared";
import { isSaaS } from "@/lib/deployment/mode";
import {
  policyLiveConnectNewConnects,
  policyLiveConnectSync,
} from "@/lib/ops/platform-policy";

export type AccountAggregationReadiness = {
  autoSyncAllowed: boolean;
  adapterRegistered: boolean;
  /** Credentials present — adapter may still be unregistered. */
  secretsProvider: AggregationPhase1ProviderId | null;
};

const adapters = new Map<AggregationProviderId, AccountAggregationAdapter>();

export function registerAccountAggregationAdapter(
  adapter: AccountAggregationAdapter,
): void {
  adapters.set(adapter.provider, adapter);
}

function ensureRegisteredAdapters(): void {
  if (!aggregationAutoSyncAllowed(isSaaS() ? "saas" : "sovereign")) return;
  if (!adapters.has("finapi") && isFinapiSecretsPresent()) {
    registerAccountAggregationAdapter(createFinapiAdapter());
  }
  if (!adapters.has("banksapi") && isBanksapiSecretsPresent()) {
    registerAccountAggregationAdapter(createBanksapiAdapter());
  }
}

export function clearAccountAggregationAdapters(): void {
  adapters.clear();
}

export function isAccountAggregationConfigured(): boolean {
  ensureRegisteredAdapters();
  if (!aggregationAutoSyncAllowed(isSaaS() ? "saas" : "sovereign")) {
    return false;
  }
  return adapters.size > 0;
}

function asAggregationProviderId(
  providerId: string | null | undefined,
): AggregationProviderId | null {
  if (!isAggregationProviderId(providerId)) return null;
  return providerId;
}

export function getRegisteredAggregationAdapter(
  providerId: string | null | undefined,
): AccountAggregationAdapter | null {
  ensureRegisteredAdapters();
  const id = asAggregationProviderId(providerId);
  if (!id) return null;
  return adapters.get(id) ?? null;
}

export function getRegisteredAggregationProvider(): AggregationProviderId | null {
  if (!isAccountAggregationConfigured()) return null;
  for (const entry of liveConnectCatalogForFamily("ais")) {
    if (adapters.has(entry.id as AggregationProviderId)) {
      return entry.id as AggregationProviderId;
    }
  }
  const first = adapters.values().next().value;
  return first?.provider ?? null;
}

/** First catalog AIS adapter that is registered and allowed to start connects. */
export function getNewConnectAggregationProvider(): AggregationProviderId | null {
  ensureRegisteredAdapters();
  for (const entry of liveConnectCatalogForFamily("ais")) {
    const id = entry.id as AggregationProviderId;
    if (!adapters.has(id)) continue;
    if (policyLiveConnectNewConnects(entry.id)) return id;
  }
  return null;
}

export function listNewConnectAggregationAdapters(): AccountAggregationAdapter[] {
  ensureRegisteredAdapters();
  const out: AccountAggregationAdapter[] = [];
  for (const entry of liveConnectCatalogForFamily("ais")) {
    const adapter = adapters.get(entry.id as AggregationProviderId);
    if (!adapter) continue;
    if (!policyLiveConnectNewConnects(entry.id)) continue;
    out.push(adapter);
  }
  return out;
}

/** AIS adapters currently allowed to Holen existing logins. */
export function listSyncAggregationAdapters(): AccountAggregationAdapter[] {
  ensureRegisteredAdapters();
  const out: AccountAggregationAdapter[] = [];
  for (const entry of liveConnectCatalogForFamily("ais")) {
    const adapter = adapters.get(entry.id as AggregationProviderId);
    if (!adapter) continue;
    if (!policyLiveConnectSync(entry.id)) continue;
    out.push(adapter);
  }
  return out;
}

/**
 * Look up the vendor adapter for a stored connection.
 * Does not apply Ops new-connect / sync knobs — callers assert those.
 */
export function getAccountAggregationAdapter(
  providerId?: string | null,
): AccountAggregationAdapter {
  if (!isAccountAggregationConfigured()) {
    throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
  }
  if (providerId != null && providerId !== "") {
    const adapter = getRegisteredAggregationAdapter(providerId);
    if (!adapter) {
      throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
    }
    return adapter;
  }
  const defaultId = getRegisteredAggregationProvider();
  const adapter = defaultId ? adapters.get(defaultId) : null;
  if (!adapter) {
    throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
  }
  return adapter;
}

export function requireAccountAggregationAdapter(
  providerId?: string | null,
): AccountAggregationAdapter {
  return getAccountAggregationAdapter(providerId);
}

export function assertAggregationNewConnects(providerId?: string | null): void {
  const id =
    asAggregationProviderId(providerId) ?? getNewConnectAggregationProvider();
  if (!id || !policyLiveConnectNewConnects(id as LiveConnectProviderId)) {
    throw new Error(
      isAccountAggregationConfigured()
        ? ACCOUNT_AGGREGATION_CONNECTS_PAUSED
        : ACCOUNT_AGGREGATION_NOT_CONFIGURED,
    );
  }
}

export function assertAggregationSync(
  providerId: string | null | undefined,
): void {
  const id = asAggregationProviderId(providerId);
  if (!id || !policyLiveConnectSync(id as LiveConnectProviderId)) {
    throw new Error(
      getRegisteredAggregationAdapter(providerId)
        ? ACCOUNT_AGGREGATION_SYNC_PAUSED
        : ACCOUNT_AGGREGATION_NOT_CONFIGURED,
    );
  }
}

export function requireNewConnectAggregationAdapter(
  providerId?: string | null,
): AccountAggregationAdapter {
  assertAggregationNewConnects(providerId);
  const id =
    asAggregationProviderId(providerId) ?? getNewConnectAggregationProvider();
  return getAccountAggregationAdapter(id);
}

export function isAggregationNewConnectsEnabled(): boolean {
  ensureRegisteredAdapters();
  for (const entry of liveConnectCatalogForFamily("ais")) {
    if (!adapters.has(entry.id as AggregationProviderId)) continue;
    if (policyLiveConnectNewConnects(entry.id)) return true;
  }
  return false;
}

export function isAggregationSyncEnabled(providerId?: string | null): boolean {
  ensureRegisteredAdapters();
  if (providerId) {
    const id = asAggregationProviderId(providerId);
    if (!id || !adapters.has(id)) return false;
    return policyLiveConnectSync(id as LiveConnectProviderId);
  }
  for (const entry of liveConnectCatalogForFamily("ais")) {
    if (!adapters.has(entry.id as AggregationProviderId)) continue;
    if (policyLiveConnectSync(entry.id)) return true;
  }
  return false;
}

export function detectAggregationSecretsProvider(): AggregationPhase1ProviderId | null {
  if (isFinapiSecretsPresent()) return "finapi";
  if (isBanksapiSecretsPresent()) return "banksapi";
  return null;
}

export function getAccountAggregationReadiness(): AccountAggregationReadiness {
  ensureRegisteredAdapters();
  const autoSyncAllowed = aggregationAutoSyncAllowed(
    isSaaS() ? "saas" : "sovereign",
  );
  return {
    autoSyncAllowed,
    adapterRegistered: autoSyncAllowed && adapters.size > 0,
    secretsProvider: autoSyncAllowed
      ? detectAggregationSecretsProvider()
      : null,
  };
}
