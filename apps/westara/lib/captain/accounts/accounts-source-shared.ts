/**
 * Source of truth for an Accounts row: connected (bank / watch-only)
 * vs manual (captain-managed).
 */

import { accountConnectionUsesBtcWatchCopy } from "@/lib/captain/accounts/accounts-settings-shared";

export type AccountSourceKind =
  | "manual"
  | "connected"
  | "watchOnly"
  | "disconnected"
  | "error";

/** Live bank or chain owns the balance (not captain-typed). */
export function accountIsLiveConnected(
  connectionStatus?: string | null,
): boolean {
  return connectionStatus === "connected" || connectionStatus === "error";
}

export function accountSourceKind(input: {
  connectionStatus?: string | null;
  accountType?: string | null;
  hasBtcWatchConnection?: boolean | null;
}): AccountSourceKind {
  if (input.hasBtcWatchConnection === true) return "watchOnly";
  const status = input.connectionStatus;
  if (status === "connected") {
    return accountConnectionUsesBtcWatchCopy(input.accountType)
      ? "watchOnly"
      : "connected";
  }
  if (status === "error") return "error";
  if (status === "disconnected") return "disconnected";
  return "manual";
}

export type AccountSourceCounts = {
  connected: number;
  manual: number;
};

/**
 * Inventory split for the Accounts KPI.
 * Live (bank / watch / error) vs self-managed (manual / disconnected).
 */
export function countAccountSources(
  rows: readonly {
    connectionStatus?: string | null;
    accountType?: string | null;
    hasBtcWatchConnection?: boolean | null;
  }[],
): AccountSourceCounts {
  let connected = 0;
  let manual = 0;
  for (const row of rows) {
    const kind = accountSourceKind(row);
    if (kind === "manual" || kind === "disconnected") manual += 1;
    else connected += 1;
  }
  return { connected, manual };
}

/** Split only when both kinds exist — otherwise the total is enough. */
export function accountSourceSplitCounts(
  rows: readonly {
    connectionStatus?: string | null;
    accountType?: string | null;
    hasBtcWatchConnection?: boolean | null;
  }[],
): AccountSourceCounts | null {
  const counts = countAccountSources(rows);
  if (counts.connected === 0 || counts.manual === 0) return null;
  return counts;
}

/** True when the list has both a live-linked row and a self-managed row. */
export function accountsListHasMixedSources(
  rows: readonly {
    connectionStatus?: string | null;
    accountType?: string | null;
    hasBtcWatchConnection?: boolean | null;
  }[],
): boolean {
  let hasManual = false;
  let hasLive = false;
  for (const row of rows) {
    const kind = accountSourceKind(row);
    if (kind === "manual" || kind === "disconnected") hasManual = true;
    else hasLive = true;
    if (hasManual && hasLive) return true;
  }
  return false;
}

export type AccountSourceLabels = {
  manual: string;
  connected: string;
  watchOnly: string;
  disconnected: string;
};

export function accountSourceLabel(
  kind: AccountSourceKind,
  labels: AccountSourceLabels,
): string | null {
  if (kind === "error") return null;
  if (kind === "watchOnly") return labels.watchOnly;
  if (kind === "connected") return labels.connected;
  if (kind === "disconnected") return labels.disconnected;
  return labels.manual;
}

/**
 * Mixed-list source words the compact status mark does not already cover.
 * Connected stays mark-only (KPI split names both counts).
 */
export function accountListSourceNeedsText(kind: AccountSourceKind): boolean {
  return kind === "manual" || kind === "disconnected" || kind === "watchOnly";
}

/**
 * List line 2 when the household mixes sources.
 * Bankdaten stay. Source words only for manual / disconnected / watch-only.
 */
export function accountListSourceLine(input: {
  mixed: boolean;
  connectionStatus?: string | null;
  accountType?: string | null;
  hasBtcWatchConnection?: boolean | null;
  bankDetails: string | null;
  labels: AccountSourceLabels;
}): string | null {
  const details = input.bankDetails?.trim() || null;
  if (!input.mixed) return details;
  const kind = accountSourceKind(input);
  if (!accountListSourceNeedsText(kind)) return details;
  const source = accountSourceLabel(kind, input.labels);
  if (!source) return details;
  if (details && !details.includes(source)) return `${source} · ${details}`;
  return details ?? source;
}
