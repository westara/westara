/**
 * Live-connect catalog — AIS aggregators and broker/depot APIs.
 * Pure: no React, DB, or vendor SDKs.
 *
 * Two product rails (do not mix):
 * - AIS (PSD2 / Web Form) — finAPI, BANKSapi, later Tink/Powens
 * - Broker / depot API — eToro, WealthAPI, IBKR Flex, later Comdirect
 *
 * eToro, WealthAPI, and IBKR must never join AGGREGATION_PROVIDER_IDS.
 */

export const LIVE_CONNECT_FAMILIES = ["ais", "broker"] as const;

export type LiveConnectFamily = (typeof LIVE_CONNECT_FAMILIES)[number];

export const LIVE_CONNECT_PROVIDER_IDS = [
  "finapi",
  "banksapi",
  "etoro",
  "wealthapi",
  "ibkr",
] as const;

export type LiveConnectProviderId = (typeof LIVE_CONNECT_PROVIDER_IDS)[number];

export const LIVE_CONNECT_KNOBS = ["newConnects", "sync"] as const;

export type LiveConnectKnob = (typeof LIVE_CONNECT_KNOBS)[number];

export type LiveConnectCatalogEntry = {
  id: LiveConnectProviderId;
  family: LiveConnectFamily;
  /** Ops / audit label — not captain chips. */
  label: string;
  /** Adapter client exists in this build. */
  clientRegistered: boolean;
  /**
   * When secrets/ready and Ops unset: AIS on, eToro / WealthAPI off (opt-in).
   */
  defaultOnWhenReady: boolean;
  /**
   * Env must be explicit true to count as env-on (eToro / WealthAPI).
   * AIS uses secrets-present as the on-default.
   */
  envOptIn: boolean;
  envEnabledKey: string;
};

export const LIVE_CONNECT_CATALOG: readonly LiveConnectCatalogEntry[] = [
  {
    id: "finapi",
    family: "ais",
    label: "finAPI",
    clientRegistered: true,
    defaultOnWhenReady: true,
    envOptIn: false,
    envEnabledKey: "FINAPI_ENABLED",
  },
  {
    id: "banksapi",
    family: "ais",
    label: "BANKSapi",
    clientRegistered: true,
    defaultOnWhenReady: false,
    envOptIn: true,
    envEnabledKey: "BANKSAPI_ENABLED",
  },
  {
    id: "etoro",
    family: "broker",
    label: "eToro",
    clientRegistered: true,
    defaultOnWhenReady: false,
    envOptIn: true,
    envEnabledKey: "ETORO_CONNECT_ENABLED",
  },
  {
    id: "wealthapi",
    family: "broker",
    label: "WealthAPI",
    clientRegistered: true,
    defaultOnWhenReady: false,
    envOptIn: true,
    envEnabledKey: "WEALTHAPI_ENABLED",
  },
  {
    id: "ibkr",
    family: "broker",
    label: "IBKR Flex",
    clientRegistered: true,
    defaultOnWhenReady: false,
    envOptIn: true,
    envEnabledKey: "IBKR_CONNECT_ENABLED",
  },
] as const;

export function isLiveConnectProviderId(
  value: string | null | undefined,
): value is LiveConnectProviderId {
  return (
    typeof value === "string" &&
    (LIVE_CONNECT_PROVIDER_IDS as readonly string[]).includes(value)
  );
}

export function liveConnectCatalogEntry(
  id: LiveConnectProviderId,
): LiveConnectCatalogEntry {
  const entry = LIVE_CONNECT_CATALOG.find((row) => row.id === id);
  if (!entry) {
    throw new Error(`Unknown live-connect provider: ${id}`);
  }
  return entry;
}

export function liveConnectCatalogForFamily(
  family: LiveConnectFamily,
): readonly LiveConnectCatalogEntry[] {
  return LIVE_CONNECT_CATALOG.filter((row) => row.family === family);
}

export type LiveConnectKnobPolicy = {
  newConnects: boolean | null;
  sync: boolean | null;
};

export type LiveConnectConnectorsPolicy = Record<
  LiveConnectProviderId,
  LiveConnectKnobPolicy
>;

export const EMPTY_LIVE_CONNECT_KNOB_POLICY: LiveConnectKnobPolicy = {
  newConnects: null,
  sync: null,
};

export function emptyLiveConnectConnectorsPolicy(): LiveConnectConnectorsPolicy {
  const out = {} as LiveConnectConnectorsPolicy;
  for (const entry of LIVE_CONNECT_CATALOG) {
    out[entry.id] = { ...EMPTY_LIVE_CONNECT_KNOB_POLICY };
  }
  return out;
}

export type LiveConnectOpsState =
  | "not_registered"
  | "secrets_missing"
  | "off"
  | "connects_off_sync_on"
  | "connects_on_sync_off"
  | "live";

export function liveConnectOpsState(input: {
  clientRegistered: boolean;
  ready: boolean;
  newConnects: boolean;
  sync: boolean;
}): LiveConnectOpsState {
  if (!input.clientRegistered) return "not_registered";
  if (!input.ready) return "secrets_missing";
  if (input.newConnects && input.sync) return "live";
  if (!input.newConnects && input.sync) return "connects_off_sync_on";
  if (input.newConnects && !input.sync) return "connects_on_sync_off";
  return "off";
}

export function labelLiveConnectOpsState(state: LiveConnectOpsState): string {
  if (state === "not_registered") return "Not registered";
  if (state === "secrets_missing") return "Secrets missing";
  if (state === "connects_off_sync_on") return "Connects off · sync on";
  if (state === "connects_on_sync_off") return "Connects on · sync off";
  if (state === "live") return "Live";
  return "Off";
}

/**
 * Env false → hard off.
 * Ops DB non-null → override (still requires ready).
 * Env true → on when ready.
 * Else defaultOnWhenReady when ready.
 */
export function resolveLiveConnectKnob(input: {
  envRaw?: string | null;
  dbValue: boolean | null | undefined;
  ready: boolean;
  defaultOnWhenReady: boolean;
  envOptIn: boolean;
}): boolean {
  const env = parseLiveConnectTriState(input.envRaw);
  if (env === false) return false;
  if (!input.ready) return false;
  if (input.dbValue != null) return input.dbValue;
  if (input.envOptIn) return env === true;
  if (env === true) return true;
  return input.defaultOnWhenReady;
}

/** true / false / 1 / 0 / yes / no; empty → undefined. */
export function parseLiveConnectTriState(
  value: string | null | undefined,
): boolean | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) return undefined;
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }
  return undefined;
}
