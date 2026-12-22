/**
 * Zuweisen status and the Accounts toolbar next step.
 * Vendor identity lives on the vendor-group module.
 */

import { inferAggregationKindFromProductName } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import type { BankAisRemoteKind } from "@/lib/captain/bank-ais/bank-ais-match-shared";
import type { BankAisConnectionRow } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  bankAisIsSameVendorGroup,
  bankAisVendorGroupAddMoreTargetId,
} from "@/lib/captain/bank-ais/bank-ais-vendor-group-shared";

/** Booked cash lines can land in Actuals. Depot / securities cannot. */
export function bankAisRemoteFeedsActuals(
  kind: BankAisRemoteKind | null | undefined,
): boolean {
  return kind !== "depot";
}

/** Securities remotes land in the Logbook — never Istwerte. */
export function bankAisRemoteFeedsLogbook(
  kind: BankAisRemoteKind | null | undefined,
): boolean {
  return kind === "depot";
}

function bankAisIsCashLikeRemoteKind(
  kind: BankAisRemoteKind | null | undefined,
): boolean {
  return kind === "cash" || kind === "savings";
}

type BankAisGlueRemote = {
  id: string;
  accountId?: string | null;
  remoteKind?: BankAisRemoteKind | null;
  remoteDisplayName?: string | null;
  status?: string;
  providerAccountId?: string | null;
};

/**
 * Stored CHECKING/SAVINGS whose product name is really card/loan/membership.
 * Official card/loan/membership is a confirmed Zuweisen choice — leave it.
 */
export function bankAisIsLegacyMisclassifiedRemote(row: {
  remoteKind?: BankAisRemoteKind | null;
  remoteDisplayName?: string | null;
}): boolean {
  const official = row.remoteKind ?? null;
  if (official != null && !bankAisIsCashLikeRemoteKind(official)) return false;
  const inferred = inferAggregationKindFromProductName(row.remoteDisplayName);
  return (
    inferred === "card" || inferred === "loan" || inferred === "membership"
  );
}

/**
 * Last-4 glue only: stored cash/savings + card-like name sharing a Giro row.
 * An official card already linked onto Giro is intentional — do not unglue.
 */
export function bankAisRemotesGluedOntoCashHost(
  rows: readonly BankAisGlueRemote[],
): string[] {
  const live = rows.filter((row) => row.status !== "revoked");
  const byAccount = new Map<string, BankAisGlueRemote[]>();
  for (const row of live) {
    const accountId = row.accountId?.trim();
    if (!accountId) continue;
    const siblings = byAccount.get(accountId);
    if (siblings) siblings.push(row);
    else byAccount.set(accountId, [row]);
  }
  const glued: string[] = [];
  for (const siblings of byAccount.values()) {
    if (siblings.length < 2) continue;
    const hasCashHost = siblings.some((row) =>
      bankAisIsCashLikeRemoteKind(row.remoteKind),
    );
    if (!hasCashHost) continue;
    for (const row of siblings) {
      if (bankAisIsLegacyMisclassifiedRemote(row)) glued.push(row.id);
    }
  }
  return glued;
}

export function bankAisRemoteIsGluedOntoCashHost(
  row: BankAisGlueRemote,
  group: readonly BankAisGlueRemote[],
): boolean {
  return bankAisRemotesGluedOntoCashHost(group).includes(row.id);
}

/** Captain chose skip on the post-consent map sheet. Not a sync failure. */
export const BANK_AIS_MAP_SKIPPED = "map_skipped";

export function bankAisIsMapSkipMarker(
  lastError: string | null | undefined,
): boolean {
  return lastError === BANK_AIS_MAP_SKIPPED || lastError === "Skipped";
}

/** Drizzle `text` status — not the narrowed union on `BankAisConnectionRow`. */
export type BankAisStatusFields = {
  status: string;
  accountId: string | null;
  lastError?: string | null;
};

export function bankAisNeedsAccountMap(row: {
  status?: string | null;
  accountId?: string | null;
  lastError?: string | null;
}): boolean {
  return (
    row.status === "linked" &&
    !row.accountId?.trim() &&
    !bankAisIsMapSkipMarker(row.lastError)
  );
}

/** Live remotes that share a Westara container with another live remote. */
export function bankAisSharedWestaraHostRemoteIds(
  rows: readonly BankAisGlueRemote[],
): string[] {
  const live = rows.filter(
    (row) => row.status !== "revoked" && row.accountId?.trim(),
  );
  const counts = new Map<string, number>();
  for (const row of live) {
    const accountId = row.accountId?.trim() as string;
    counts.set(accountId, (counts.get(accountId) ?? 0) + 1);
  }
  return live
    .filter((row) => (counts.get(row.accountId?.trim() as string) ?? 0) > 1)
    .map((row) => row.id);
}

export function bankAisHasSharedWestaraHost(
  rows: readonly BankAisGlueRemote[],
): boolean {
  return bankAisSharedWestaraHostRemoteIds(rows).length > 0;
}

/** Another live remote still uses this Westara container. */
export function bankAisAccountHasLiveRemote(
  rows: readonly Pick<BankAisGlueRemote, "status" | "accountId">[],
  accountId: string | null | undefined,
): boolean {
  const id = accountId?.trim();
  if (!id) return false;
  return rows.some(
    (row) => row.status !== "revoked" && row.accountId?.trim() === id,
  );
}

/** Assignment is still open — never-mapped remotes or legacy glue. Not a confirmed skip. */
export function bankAisGroupNeedsAccountMap(
  rows: readonly (BankAisGlueRemote & {
    lastError?: string | null;
  })[],
): boolean {
  return (
    rows.some((row) => bankAisNeedsAccountMap(row)) ||
    bankAisRemotesGluedOntoCashHost(rows).length > 0
  );
}

/** Gold / Konto / overflow may reopen assign for skip, glue, or an intentional share. */
export function bankAisGroupMayRematch(
  rows: readonly (BankAisGlueRemote & {
    lastError?: string | null;
  })[],
): boolean {
  return (
    rows.some((row) => bankAisCanRemap(row) || bankAisCanRelinkRevoked(row)) ||
    bankAisRemotesGluedOntoCashHost(rows).length > 0 ||
    bankAisHasSharedWestaraHost(rows)
  );
}

/** Gold Zuweisen / apply target. Prefer never-mapped, then skip, then shared. */
export function bankAisFirstMapRemoteId(
  rows: readonly (BankAisGlueRemote & {
    lastError?: string | null;
  })[],
): string | null {
  const unmapped = rows.find((row) => bankAisNeedsAccountMap(row));
  if (unmapped) return unmapped.id;
  const skipped = rows.find((row) => bankAisCanRemap(row));
  if (skipped) return skipped.id;
  const glued = bankAisRemotesGluedOntoCashHost(rows)[0];
  if (glued) return glued;
  return bankAisSharedWestaraHostRemoteIds(rows)[0] ?? null;
}

/** Auto-open Zuweisen only for remotes that were never assigned. */
export function bankAisFirstAutoOpenMapRemoteId(
  rows: readonly (BankAisGlueRemote & {
    lastError?: string | null;
  })[],
): string | null {
  return rows.find((row) => bankAisNeedsAccountMap(row))?.id ?? null;
}

/** Unmapped remotes, including an earlier skip — can reopen the map. */
export function bankAisCanRemap(row: {
  status?: string | null;
  accountId?: string | null;
}): boolean {
  return row.status === "linked" && !row.accountId?.trim();
}

/** Disconnect left a remote on this login that can be assigned again. */
export function bankAisCanRelinkRevoked(row: {
  status?: string | null;
  accountId?: string | null;
  providerAccountId?: string | null;
  disconnectScheduledAt?: string | Date | null;
}): boolean {
  if (
    row.disconnectScheduledAt != null &&
    String(row.disconnectScheduledAt).length > 0
  ) {
    return false;
  }
  return (
    row.status === "revoked" &&
    Boolean(row.accountId?.trim() || row.providerAccountId?.trim())
  );
}

type BankAisRelinkGroupRow = Pick<
  BankAisConnectionRow,
  "id" | "status" | "vendorConnectionId" | "requisitionId"
> & {
  accountId?: string | null;
  providerAccountId?: string | null;
  disconnectScheduledAt?: string | null;
};

/** This login still has disconnected products that Zuweisen can restore. */
export function bankAisVendorGroupHasRelinkableRevoked<
  T extends BankAisRelinkGroupRow,
>(origin: T, connections: readonly T[]): boolean {
  return connections.some(
    (row) =>
      bankAisCanRelinkRevoked(row) && bankAisIsSameVendorGroup(origin, row),
  );
}

/**
 * Unique live login that still has disconnected products to restore.
 * Null when none, or when two live logins both have leftovers.
 */
export function bankAisLiveGroupRelinkTargetId<T extends BankAisRelinkGroupRow>(
  connections: readonly T[],
): string | null {
  const live = connections.filter((row) => row.status !== "revoked");
  const groups: T[][] = [];
  for (const row of live) {
    const bucket = groups.find((members) =>
      members.some((member) => bankAisIsSameVendorGroup(member, row)),
    );
    if (bucket) bucket.push(row);
    else groups.push([row]);
  }
  const hits = groups.flatMap((group) => {
    const connectionId = bankAisVendorGroupAddMoreTargetId(group);
    if (!connectionId) return [];
    const origin = group.find((row) => row.id === connectionId);
    if (!origin) return [];
    return bankAisVendorGroupHasRelinkableRevoked(origin, connections)
      ? [connectionId]
      : [];
  });
  return hits.length === 1 ? (hits[0] ?? null) : null;
}

/** Linked remotes that can receive booked lines. */
export function bankAisIsMapped(
  row: Pick<BankAisStatusFields, "status" | "accountId">,
): boolean {
  return row.status === "linked" && Boolean(row.accountId?.trim());
}

/** Newest last-sync among mapped remotes is older than this → fetch again. */
export const BANK_AIS_SYNC_STALE_MS = 24 * 60 * 60 * 1000;

export type BankAisToolbarPhase = "connect" | "map" | "sync" | "healthy";

export type BankAisToolbarState = {
  phase: BankAisToolbarPhase;
  /** First remote that still needs a Captain account. */
  remapConnectionId: string | null;
  remapOpenCount: number;
  /** Skipped remotes — gold Zuweisen, no auto-open. */
  canRemapSkipped: boolean;
  /** Mapped remotes that feed Istwerte. */
  syncConnectionIds: string[];
  /** Mapped remotes that feed the Logbook (depot). */
  logbookSyncConnectionIds: string[];
  lastSyncedAt: string | null;
};

/** Accounts / complete fetch both destinations. Istwerte uses cash only. */
export function bankAisToolbarFetchIds(state: BankAisToolbarState): string[] {
  const ids = new Set<string>();
  for (const id of state.syncConnectionIds) ids.add(id);
  for (const id of state.logbookSyncConnectionIds) ids.add(id);
  return [...ids];
}

/** Omit `syncProviders` to skip filtering (legacy tests / incomplete status). */
export function bankAisProviderAllowsHolen(
  provider: string | null | undefined,
  syncProviders: readonly string[] | null | undefined,
): boolean {
  if (syncProviders == null) return true;
  const id = provider?.trim();
  if (!id) return false;
  return syncProviders.includes(id);
}

export function bankAisHolenConnectionIds(
  connectionIds: readonly string[],
  connections: readonly Pick<BankAisConnectionRow, "id" | "provider">[],
  syncProviders: readonly string[] | null | undefined,
): string[] {
  if (syncProviders == null) return [...connectionIds];
  const allow = new Set(
    connections
      .filter((row) => bankAisProviderAllowsHolen(row.provider, syncProviders))
      .map((row) => row.id),
  );
  return connectionIds.filter((id) => allow.has(id));
}

type BankAisFlowRow = Pick<
  BankAisConnectionRow,
  "id" | "status" | "accountId" | "lastError" | "lastSyncedAt"
> & {
  remoteKind?: BankAisConnectionRow["remoteKind"];
  remoteDisplayName?: BankAisConnectionRow["remoteDisplayName"];
};

function latestLastSyncedAt(
  rows: readonly Pick<BankAisConnectionRow, "lastSyncedAt">[],
): string | null {
  let latest: string | null = null;
  for (const row of rows) {
    const value = row.lastSyncedAt?.trim();
    if (value && (!latest || value > latest)) latest = value;
  }
  return latest;
}

export function bankAisIsSyncStale(
  lastSyncedAt: string | null | undefined,
  now: Date = new Date(),
  staleMs = BANK_AIS_SYNC_STALE_MS,
): boolean {
  const raw = lastSyncedAt?.trim();
  if (!raw) return true;
  const at = Date.parse(raw);
  if (Number.isNaN(at)) return true;
  return now.getTime() - at > staleMs;
}

/**
 * Accounts toolbar — one next step, never three peer actions.
 * Map (unassigned remotes) beats first/stale fetch; healthy hides the primary.
 */
export function resolveBankAisToolbarState(
  connections: readonly BankAisFlowRow[],
  now: Date = new Date(),
): BankAisToolbarState {
  const live = connections.filter((row) => row.status !== "revoked");
  const gluedIds = new Set(bankAisRemotesGluedOntoCashHost(live));
  const unlinked = live.filter((row) => bankAisCanRemap(row));
  const needsGoldMap = live.filter(
    (row) => bankAisCanRemap(row) || gluedIds.has(row.id),
  );
  const skippedUnmapped = live.filter(
    (row) => bankAisCanRemap(row) && !bankAisNeedsAccountMap(row),
  );
  const mapped = live.filter(
    (row) => bankAisIsMapped(row) && !gluedIds.has(row.id),
  );
  const actualsMapped = mapped.filter((row) =>
    bankAisRemoteFeedsActuals(row.remoteKind),
  );
  const logbookMapped = mapped.filter((row) =>
    bankAisRemoteFeedsLogbook(row.remoteKind),
  );
  const fetchMapped = [...actualsMapped, ...logbookMapped];
  const lastSyncedAt = latestLastSyncedAt(fetchMapped);
  const syncConnectionIds = actualsMapped.map((row) => row.id);
  const logbookSyncConnectionIds = logbookMapped.map((row) => row.id);
  const canRemapSkipped = skippedUnmapped.length > 0;
  const sharedRemapId = bankAisSharedWestaraHostRemoteIds(live)[0] ?? null;

  if (needsGoldMap.length > 0) {
    return {
      phase: "map",
      remapConnectionId: bankAisFirstMapRemoteId(live),
      remapOpenCount: unlinked.length || needsGoldMap.length,
      canRemapSkipped,
      syncConnectionIds,
      logbookSyncConnectionIds,
      lastSyncedAt,
    };
  }

  if (mapped.length > 0) {
    const needsFetch = fetchMapped.some((row) =>
      bankAisIsSyncStale(row.lastSyncedAt, now),
    );
    return {
      phase: needsFetch ? "sync" : "healthy",
      remapConnectionId: sharedRemapId,
      remapOpenCount: 0,
      canRemapSkipped,
      syncConnectionIds,
      logbookSyncConnectionIds,
      lastSyncedAt,
    };
  }

  if (live.some((row) => row.status === "linked")) {
    return {
      phase: "healthy",
      remapConnectionId: sharedRemapId,
      remapOpenCount: 0,
      canRemapSkipped,
      syncConnectionIds,
      logbookSyncConnectionIds,
      lastSyncedAt: null,
    };
  }

  return {
    phase: "connect",
    remapConnectionId: null,
    remapOpenCount: 0,
    canRemapSkipped: false,
    syncConnectionIds: [],
    logbookSyncConnectionIds: [],
    lastSyncedAt: null,
  };
}

/** Einrichten Open Banking ticks — connected · assigned · first fetch. */
export type BankAisSetupProgress = {
  connected: boolean;
  mapped: boolean;
  synced: boolean;
};

export function resolveBankAisSetupProgress(
  connections: readonly (BankAisStatusFields & {
    lastSyncedAt: string | null;
  })[],
): BankAisSetupProgress {
  const linked = connections.filter((row) => row.status === "linked");
  const mappedRows = linked.filter((row) => bankAisIsMapped(row));
  const stillNeedsMap = linked.some((row) => bankAisNeedsAccountMap(row));
  const connected = linked.length > 0;
  const mapped = connected && !stillNeedsMap;
  const synced =
    mapped &&
    (mappedRows.length === 0 ||
      mappedRows.every((row) => Boolean(row.lastSyncedAt?.trim())));
  return { connected, mapped, synced };
}
