/**
 * Ops-facing live-connect posture (AIS + broker APIs).
 * Client-safe — no secrets.
 */

import {
  LIVE_CONNECT_CATALOG,
  type LiveConnectFamily,
  type LiveConnectKnobPolicy,
  type LiveConnectOpsState,
  type LiveConnectProviderId,
  labelLiveConnectOpsState,
  liveConnectOpsState,
} from "@/lib/captain/live-connect/live-connect-catalog-shared";

export type OpsLiveConnectEffective = {
  id: LiveConnectProviderId;
  family: LiveConnectFamily;
  label: string;
  clientRegistered: boolean;
  /** AIS default-on (finAPI). Opt-in adapters stay quiet without secrets. */
  defaultOnWhenReady: boolean;
  secretsPresent: boolean;
  envHardOff: boolean;
  db: LiveConnectKnobPolicy;
  newConnects: boolean;
  sync: boolean;
  state: LiveConnectOpsState;
};

export function buildOpsLiveConnectEffectiveRow(input: {
  id: LiveConnectProviderId;
  secretsPresent: boolean;
  envHardOff: boolean;
  db: LiveConnectKnobPolicy;
  newConnects: boolean;
  sync: boolean;
}): OpsLiveConnectEffective {
  const entry = LIVE_CONNECT_CATALOG.find((row) => row.id === input.id);
  if (!entry) {
    throw new Error(`Unknown live-connect provider: ${input.id}`);
  }
  const ready = entry.clientRegistered && input.secretsPresent;
  return {
    id: entry.id,
    family: entry.family,
    label: entry.label,
    clientRegistered: entry.clientRegistered,
    defaultOnWhenReady: entry.defaultOnWhenReady,
    secretsPresent: input.secretsPresent,
    envHardOff: input.envHardOff,
    db: {
      newConnects: input.db.newConnects,
      sync: input.db.sync,
    },
    newConnects: input.newConnects,
    sync: input.sync,
    state: liveConnectOpsState({
      clientRegistered: entry.clientRegistered,
      ready,
      newConnects: input.newConnects,
      sync: input.sync,
    }),
  };
}

export function opsLiveConnectRowsForFamily(
  rows: readonly OpsLiveConnectEffective[],
  family: LiveConnectFamily,
): OpsLiveConnectEffective[] {
  return rows.filter((row) => row.family === family);
}

export function opsLiveConnectHref(
  family: LiveConnectFamily,
): "/ops/connect" | "/ops/connect?tab=brokers" {
  return family === "ais" ? "/ops/connect" : "/ops/connect?tab=brokers";
}

/** Compact Cockpit chip — shorter than the Ops policy-card state label. */
export function formatOpsLiveConnectChip(row: OpsLiveConnectEffective): string {
  const state =
    row.state === "connects_off_sync_on"
      ? "Sync only"
      : row.state === "connects_on_sync_off"
        ? "Connects only"
        : labelLiveConnectOpsState(row.state);
  return `${row.label} · ${state}`;
}

/**
 * Cockpit chip tone. Policy Off / Not registered stay quiet.
 * Secrets missing on a registered client is the only warn.
 */
export function opsLiveConnectChipWarn(row: OpsLiveConnectEffective): boolean {
  return row.state === "secrets_missing" && row.defaultOnWhenReady;
}
