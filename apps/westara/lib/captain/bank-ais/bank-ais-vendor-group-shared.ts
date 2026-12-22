/**
 * One bank login: vendor-group identity, Trennen rows, and the linked row used for add-scope.
 */

import { usableAisOwnerLabel } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import type { BankAisConnectionRow } from "@/lib/captain/bank-ais/bank-ais-shared";

/**
 * Vendor-group remotes for Trennen. Wipe retries include already-revoked
 * siblings so a failed wipe still sees every host on that login.
 */
export function bankAisVendorGroupRowsForDisconnect<
  T extends Pick<
    BankAisConnectionRow,
    "id" | "status" | "vendorConnectionId" | "requisitionId"
  >,
>(
  existing: T,
  listed: readonly T[],
  options?: { includeRevokedSiblings?: boolean },
): T[] {
  const same = listed.filter((row) => bankAisIsSameVendorGroup(existing, row));
  const pool = options?.includeRevokedSiblings
    ? same
    : same.filter((row) => row.status !== "revoked");
  if (pool.length === 0) return [existing];
  if (pool.some((row) => row.id === existing.id)) return pool;
  return [...pool, existing];
}

/** Linked login to send for add-scope — never the error/expired representative. */
export function bankAisVendorGroupAddMoreTargetId(
  rows: readonly Pick<
    BankAisConnectionRow,
    "id" | "status" | "vendorConnectionId"
  >[],
): string | null {
  const linked = rows.find(
    (row) => row.status === "linked" && Boolean(row.vendorConnectionId?.trim()),
  );
  return linked?.id ?? null;
}

/** Drop pending/error leftovers or a duplicate of the same vendor account — never another live product. */
export function bankAisShouldRevokeSibling(input: {
  status: string;
  providerAccountId?: string | null;
  keepProviderAccountId?: string | null;
}): boolean {
  const keep = input.keepProviderAccountId?.trim();
  const theirs = input.providerAccountId?.trim();
  if (keep && theirs && keep === theirs) return true;
  return input.status === "pending" || input.status === "error";
}

export function bankAisIsSameVendorGroup(
  a: Pick<BankAisConnectionRow, "vendorConnectionId" | "requisitionId" | "id">,
  b: Pick<BankAisConnectionRow, "vendorConnectionId" | "requisitionId" | "id">,
): boolean {
  if (a.id === b.id) return true;
  if (a.vendorConnectionId && a.vendorConnectionId === b.vendorConnectionId) {
    return true;
  }
  return Boolean(a.requisitionId && a.requisitionId === b.requisitionId);
}

export type BankAisVendorGroupRow = Pick<
  BankAisConnectionRow,
  | "id"
  | "vendorConnectionId"
  | "requisitionId"
  | "institutionName"
  | "status"
  | "lastSyncedAt"
  | "remoteDisplayName"
  | "remoteKind"
> &
  Partial<
    Pick<
      BankAisConnectionRow,
      | "institutionId"
      | "remoteHolderName"
      | "ibanMasked"
      | "disconnectScheduledAt"
    >
  >;

export type BankAisVendorGroup<T extends BankAisVendorGroupRow> = {
  /** Connection id to send for renew / disconnect. */
  id: string;
  institutionName: string | null;
  lastSyncedAt: string | null;
  connections: T[];
};

/**
 * Live remotes that share a vendor login.
 * Revoked rows stay while vendor DELETE is still outstanding. Pass
 * `includeDisconnected` so Integrationen can still show a bank for wipe
 * restore after the login is gone.
 */
export function groupBankAisVendorGroups<T extends BankAisVendorGroupRow>(
  rows: readonly T[],
  options?: { includeDisconnected?: boolean },
): BankAisVendorGroup<T>[] {
  const live = options?.includeDisconnected
    ? [...rows]
    : rows.filter(
        (row) => row.status !== "revoked" || Boolean(row.disconnectScheduledAt),
      );
  const groups: T[][] = [];
  for (const row of live) {
    const bucket = groups.find((members) =>
      members.some((member) => bankAisIsSameVendorGroup(member, row)),
    );
    if (bucket) bucket.push(row);
    else groups.push([row]);
  }
  return groups.flatMap((connections) => {
    const representative =
      connections.find(
        (row) => row.status === "error" || row.status === "expired",
      ) ??
      connections.find((row) => row.status === "linked") ??
      connections[0];
    if (!representative) return [];
    let lastSyncedAt: string | null = null;
    for (const row of connections) {
      const value = row.lastSyncedAt?.trim();
      if (value && (!lastSyncedAt || value > lastSyncedAt)) {
        lastSyncedAt = value;
      }
    }
    return [
      {
        id: representative.id,
        institutionName:
          connections.find((row) => row.institutionName?.trim())
            ?.institutionName ?? null,
        lastSyncedAt,
        connections,
      },
    ];
  });
}

export function listBankAisVendorGroupIds<T extends BankAisVendorGroupRow>(
  rows: readonly T[],
  originId: string,
): string[] {
  const origin = rows.find((row) => row.id === originId);
  if (!origin) return [originId];
  return rows
    .filter(
      (row) =>
        row.status !== "revoked" && bankAisIsSameVendorGroup(origin, row),
    )
    .map((row) => row.id);
}

function bankAisVendorGroupIsBroken<T extends BankAisVendorGroupRow>(
  group: BankAisVendorGroup<T>,
): boolean {
  return (
    group.connections.length > 0 &&
    group.connections.every(
      (row) => row.status === "error" || row.status === "expired",
    )
  );
}

function bankAisVendorGroupIsHealthy<T extends BankAisVendorGroupRow>(
  group: BankAisVendorGroup<T>,
): boolean {
  return (
    group.connections.some((row) => row.status === "linked") &&
    !bankAisVendorGroupIsBroken(group)
  );
}

function bankAisVendorGroupInstitutionId<T extends BankAisVendorGroupRow>(
  group: BankAisVendorGroup<T>,
): string | null {
  for (const row of group.connections) {
    const id = row.institutionId?.trim();
    if (id) return id;
  }
  return null;
}

function bankAisVendorGroupHolderKeys<T extends BankAisVendorGroupRow>(
  group: BankAisVendorGroup<T>,
): Set<string> {
  const keys = new Set<string>();
  for (const row of group.connections) {
    const label = usableAisOwnerLabel(row.remoteHolderName);
    if (label) keys.add(label.toLocaleLowerCase());
  }
  return keys;
}

/** Same catalog bank, and Inhaber overlap — or the leftover login never stored a holder. */
function bankAisVendorGroupIsSuccessorOf<T extends BankAisVendorGroupRow>(
  healthy: BankAisVendorGroup<T>,
  broken: BankAisVendorGroup<T>,
): boolean {
  const healthyId = bankAisVendorGroupInstitutionId(healthy);
  const brokenId = bankAisVendorGroupInstitutionId(broken);
  if (!healthyId || !brokenId || healthyId !== brokenId) return false;
  const brokenHolders = bankAisVendorGroupHolderKeys(broken);
  if (brokenHolders.size === 0) return true;
  const healthyHolders = bankAisVendorGroupHolderKeys(healthy);
  for (const key of brokenHolders) {
    if (healthyHolders.has(key)) return true;
  }
  return false;
}

/**
 * After a successful reconnect, leftover error/expired logins at the *same*
 * catalog bank + holder are noise. Brand name is not identity — two Revolut
 * consents (different institution ids / owners) stay visible even if one fails.
 */
export function hideSupersededBankAisVendorGroups<
  T extends BankAisVendorGroupRow,
>(groups: readonly BankAisVendorGroup<T>[]): BankAisVendorGroup<T>[] {
  const healthy = groups.filter((group) => bankAisVendorGroupIsHealthy(group));
  return groups.filter((group) => {
    if (!bankAisVendorGroupIsBroken(group)) return true;
    return !healthy.some((other) =>
      bankAisVendorGroupIsSuccessorOf(other, group),
    );
  });
}

/** Remotes for the just-connected login. Missing origin id → empty, never [0]. */
export function listBankAisOriginSiblings<
  T extends Pick<
    BankAisConnectionRow,
    "id" | "status" | "vendorConnectionId" | "requisitionId"
  >,
>(
  connections: readonly T[],
  originId?: string | null,
  options?: { includeRevokedSiblings?: boolean },
): T[] {
  const id = originId?.trim();
  if (!id) return [];
  const origin = connections.find((row) => row.id === id);
  if (!origin) return [];
  return connections.filter((row) => {
    if (!options?.includeRevokedSiblings && row.status === "revoked") {
      return false;
    }
    return bankAisIsSameVendorGroup(origin, row);
  });
}

/** Live remotes plus, on rematch, revoked siblings of this login. */
export function bankAisMapSheetConnections<
  T extends Pick<
    BankAisConnectionRow,
    "id" | "status" | "vendorConnectionId" | "requisitionId"
  >,
>(
  connections: readonly T[],
  originId: string | null | undefined,
  includeRevokedSiblings: boolean,
): T[] {
  const live = connections.filter((row) => row.status !== "revoked");
  if (!includeRevokedSiblings) return live;
  const origin = connections.find((row) => row.id === originId?.trim()) ?? null;
  if (!origin) return live;
  const revoked = connections.filter(
    (row) => row.status === "revoked" && bankAisIsSameVendorGroup(origin, row),
  );
  if (revoked.length === 0) return live;
  return [...live, ...revoked];
}

/**
 * Post-connect recap: one row per live bank login.
 * Duplicate remotes on the same login (same IBAN / Giro twice) collapse.
 * Other connected banks stay visible — not only the login just finished.
 */
export function listBankAisReturnSyncBanks<T extends BankAisVendorGroupRow>(
  connections: readonly T[],
  originId?: string | null,
): BankAisVendorGroup<T>[] {
  const groups = hideSupersededBankAisVendorGroups(
    groupBankAisVendorGroups(connections),
  );
  if (!originId?.trim()) return groups;
  const origin = connections.find((row) => row.id === originId);
  if (!origin) return groups;
  const index = groups.findIndex((group) =>
    group.connections.some((row) => bankAisIsSameVendorGroup(origin, row)),
  );
  if (index <= 0) return groups;
  const next = groups.slice();
  const [current] = next.splice(index, 1);
  return current ? [current, ...next] : groups;
}

/** Merge a vendor-login payload into the household inventory without dropping other banks. */
export function mergeBankAisConnectionRows<
  T extends Pick<
    BankAisConnectionRow,
    "id" | "status" | "vendorConnectionId" | "requisitionId"
  >,
>(current: readonly T[], incoming: readonly T[]): T[] {
  const liveIncoming = incoming.filter((row) => row.status !== "revoked");
  if (liveIncoming.length === 0) {
    return current.filter((row) => row.status !== "revoked");
  }
  const incomingIds = new Set(liveIncoming.map((row) => row.id));
  const origin = liveIncoming[0];
  const kept = current.filter((row) => {
    if (row.status === "revoked") return false;
    if (incomingIds.has(row.id)) return false;
    return !origin || !bankAisIsSameVendorGroup(origin, row);
  });
  return [...kept, ...liveIncoming];
}
