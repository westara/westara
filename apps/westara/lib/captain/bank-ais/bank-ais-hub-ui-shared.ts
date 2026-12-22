/**
 * Client-safe Open Banking hub rows, whispers, and Integrationen labels.
 * No vendor, DB, or React.
 */

import { usableAisOwnerLabel } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import { bankAisIsDepotTapeLastError } from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import {
  type BankAisConnectionRow,
  type BankAisRemoteKind,
  type BankAisToolbarPhase,
  bankAisDisplayError,
  bankAisHolenConnectionIds,
  bankAisIsSignInMarker,
  bankAisNeedsReauthSoon,
  bankAisRemoteFeedsActuals,
  bankAisRemoteFeedsLogbook,
  bankAisToolbarFetchIds,
  groupBankAisVendorGroups,
  hideSupersededBankAisVendorGroups,
  isBankAisAccessExpired,
  resolveBankAisToolbarState,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { formatDateTime } from "@/lib/captain/core/formatters";
import type { CaptainStatusTone } from "@/lib/captain/core/status-pill-shared";

function bankAisConnectionRank(status: BankAisConnectionRow["status"]): number {
  if (status === "linked") return 0;
  if (status === "error" || status === "expired") return 1;
  if (status === "pending") return 2;
  return 3;
}

/** Prefer a live link over a leftover pending renew/connect on the same account. */
export function bankAisConnectionsForAccount(
  connections: readonly BankAisConnectionRow[],
  accountId: string | null | undefined,
): BankAisConnectionRow[] {
  if (!accountId) return [];
  return connections
    .filter((row) => row.accountId === accountId && row.status !== "revoked")
    .sort(
      (a, b) =>
        bankAisConnectionRank(a.status) - bankAisConnectionRank(b.status),
    );
}

export function bankAisConnectionForAccount(
  connections: readonly BankAisConnectionRow[],
  accountId: string | null | undefined,
): BankAisConnectionRow | null {
  return bankAisConnectionsForAccount(connections, accountId)[0] ?? null;
}

export type BankAisHubKind =
  | "none"
  | "pending"
  | "linked"
  | "reauth"
  | "signIn"
  | "expired"
  | "error";

export type BankAisHubPresentation = {
  kind: BankAisHubKind;
  tone: CaptainStatusTone;
};

export type BankAisActualsWhisper = {
  bankLabel: string | null;
  bankCount: number;
  lastSyncedAt: string | null;
  /** First mapped remote — same order as Accounts `syncConnectionIds`. */
  connectionId: string | null;
  /** Every mapped remote Istwerte holen must fetch (not just the newest). */
  connectionIds: string[];
  canSync: boolean;
};

/** Label for Holen: cash bookings, depot only, or both on Accounts. */
export type BankAisSyncCtaTone = "actuals" | "depot" | "bank";

export function bankAisSyncCtaTone(input: {
  cashIds: readonly string[];
  depotIds: readonly string[];
}): BankAisSyncCtaTone {
  const cash = input.cashIds.length > 0;
  const depot = input.depotIds.length > 0;
  if (depot && !cash) return "depot";
  if (cash && depot) return "bank";
  return "actuals";
}

/**
 * Konten already shows gold Holen. The source chip stays a status pill
 * (dot + names). Fleet and Istwerte keep the chip refresh — they have no
 * sibling button. Brokers-only Konten keep it too, because gold Holen is absent.
 */
export function accountsHeaderChipSkipsRefresh(input: {
  surface: "actuals" | "logbook" | "accounts";
  phase: BankAisToolbarPhase;
  bankCanSync: boolean;
  goldConnect: boolean;
}): boolean {
  return (
    input.surface === "accounts" &&
    input.goldConnect &&
    input.phase === "sync" &&
    input.bankCanSync
  );
}

/** Still-linked remotes stay on Holen chrome even when lastError is a tape note. */
export function bankAisRemoteIsLiveFeed(
  row: BankAisConnectionRow,
  now: Date = new Date(),
): boolean {
  const kind = bankAisHubPresentation(row, now).kind;
  if (kind === "linked" || kind === "reauth" || kind === "signIn") return true;
  return kind === "error" && row.status === "linked";
}

function bankAisLiveFeedGroups(
  connections: readonly BankAisConnectionRow[],
  now: Date,
  feeds: (kind: BankAisRemoteKind | null) => boolean,
) {
  const live = connections.filter(
    (row) => bankAisRemoteIsLiveFeed(row, now) && feeds(row.remoteKind),
  );
  return {
    live,
    groups: hideSupersededBankAisVendorGroups(groupBankAisVendorGroups(live)),
  };
}

function bankAisWhisperIdentity(
  groups: ReturnType<typeof groupBankAisVendorGroups<BankAisConnectionRow>>,
): { bankLabel: string | null; bankCount: number } {
  if (groups.length === 0) return { bankLabel: null, bankCount: 0 };
  if (groups.length > 1) return { bankLabel: null, bankCount: groups.length };
  const group = groups[0];
  const name = group?.institutionName?.trim() || "";
  const label = group
    ? formatBankAisVendorGroupActionLabel(name, group.connections)
    : "";
  return { bankLabel: label || null, bankCount: 1 };
}

function buildBankAisFeedWhisper(
  connections: readonly BankAisConnectionRow[],
  now: Date,
  feeds: (kind: BankAisRemoteKind | null) => boolean,
  connectionIds: string[],
): BankAisActualsWhisper | null {
  const { live, groups } = bankAisLiveFeedGroups(connections, now, feeds);
  if (live.length === 0) return null;
  const latest = [...live].sort((a, b) => {
    const aAt = a.lastSyncedAt ? Date.parse(a.lastSyncedAt) : 0;
    const bAt = b.lastSyncedAt ? Date.parse(b.lastSyncedAt) : 0;
    return bAt - aAt;
  })[0];
  const identity = bankAisWhisperIdentity(groups);
  return {
    bankLabel: identity.bankLabel,
    bankCount: identity.bankCount,
    lastSyncedAt: latest?.lastSyncedAt ?? null,
    connectionId: connectionIds[0] ?? null,
    connectionIds,
    canSync: connectionIds.length > 0,
  };
}

/** Quiet Actuals line — hidden until at least one live remote exists.
 *  `bankCount` is live bank logins, not remotes. Fetch still uses every
 *  mapped remote (same set as the Accounts toolbar). */
export function buildBankAisActualsWhisper(
  connections: readonly BankAisConnectionRow[],
  now: Date = new Date(),
  syncProviders?: readonly string[] | null,
): BankAisActualsWhisper | null {
  return buildBankAisFeedWhisper(
    connections,
    now,
    bankAisRemoteFeedsActuals,
    bankAisHolenConnectionIds(
      resolveBankAisToolbarState(connections, now).syncConnectionIds,
      connections,
      syncProviders,
    ),
  );
}

/** Quiet Logbook line — only mapped SECURITY / depot remotes. */
export function buildBankAisLogbookWhisper(
  connections: readonly BankAisConnectionRow[],
  now: Date = new Date(),
  syncProviders?: readonly string[] | null,
): BankAisActualsWhisper | null {
  return buildBankAisFeedWhisper(
    connections,
    now,
    bankAisRemoteFeedsLogbook,
    bankAisHolenConnectionIds(
      resolveBankAisToolbarState(connections, now).logbookSyncConnectionIds,
      connections,
      syncProviders,
    ),
  );
}

/** Quiet Accounts line — cash and depot remotes (Holen fetches both). */
export function buildBankAisAccountsWhisper(
  connections: readonly BankAisConnectionRow[],
  now: Date = new Date(),
  syncProviders?: readonly string[] | null,
): BankAisActualsWhisper | null {
  const state = resolveBankAisToolbarState(connections, now);
  return buildBankAisFeedWhisper(
    connections,
    now,
    (kind) =>
      bankAisRemoteFeedsActuals(kind) || bankAisRemoteFeedsLogbook(kind),
    bankAisHolenConnectionIds(
      bankAisToolbarFetchIds(state),
      connections,
      syncProviders,
    ),
  );
}

/** Display fields only — `remoteKind` is a string at the DB boundary. */
export type BankAisDisplayRemote = {
  ibanMasked?: string | null;
  remoteKind?: string | null;
  remoteHolderName?: string | null;
  remoteDisplayName?: string | null;
};

/** Same-IBAN remotes on one host look like one Giro twice — keep one row. */
export function collapseBankAisDisplayRemotes<T extends BankAisDisplayRemote>(
  remotes: readonly T[],
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of remotes) {
    const iban = row.ibanMasked?.replace(/\s+/g, "").toLocaleUpperCase() ?? "";
    const holder =
      usableAisOwnerLabel(row.remoteHolderName)?.toLocaleLowerCase() ?? "";
    const product =
      row.remoteDisplayName?.trim().toLocaleLowerCase() || row.remoteKind || "";
    const key = `${iban}|${holder}|${product}`;
    if ((iban || holder) && seen.has(key)) continue;
    if (iban || holder) seen.add(key);
    out.push(row);
  }
  return out;
}

/** Accounts hub mark: unique products on one host, twins collapsed. */
export function summarizeBankAisAccountRemotes(
  remotes: readonly BankAisDisplayRemote[],
): { count: number; labels: string[] } {
  const unique = collapseBankAisDisplayRemotes(remotes);
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const row of unique) {
    const name = row.remoteDisplayName?.trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    labels.push(name);
  }
  return { count: unique.length, labels };
}

export function bankAisVendorGroupAttentionKind(
  connections: readonly BankAisConnectionRow[],
  now: Date = new Date(),
): Extract<BankAisHubKind, "reauth" | "signIn" | "expired" | "error"> | null {
  let kind: Extract<
    BankAisHubKind,
    "reauth" | "signIn" | "expired" | "error"
  > | null = null;
  for (const row of connections) {
    const next = bankAisHubPresentation(row, now).kind;
    if (next === "error") return "error";
    if (next === "expired") kind = "expired";
    else if (next === "signIn" && kind !== "expired") kind = "signIn";
    else if (next === "reauth" && kind !== "expired" && kind !== "signIn") {
      kind = "reauth";
    }
  }
  return kind;
}

export const BANK_AIS_INTEGRATIONS_PATH = "/settings/integrations";
export const BANK_AIS_OPEN_BANK_QUERY = "aisBank";

/** Integrations list, or the same list with one bank sheet requested. */
export function bankAisIntegrationsOpenHref(
  connectionId?: string | null,
): string {
  const id = connectionId?.trim();
  if (!id) return BANK_AIS_INTEGRATIONS_PATH;
  return `${BANK_AIS_INTEGRATIONS_PATH}?${BANK_AIS_OPEN_BANK_QUERY}=${encodeURIComponent(id)}`;
}

export function bankAisVendorGroupNeedsRenew(
  connections: readonly BankAisConnectionRow[],
  now: Date = new Date(),
): boolean {
  return bankAisVendorGroupAttentionKind(connections, now) != null;
}

export function bankAisVendorGroupProductLabels(
  connections: readonly Pick<
    BankAisConnectionRow,
    "remoteDisplayName" | "remoteKind"
  >[],
  kindLabel: (kind: BankAisRemoteKind | null | undefined) => string | null,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of connections) {
    const name = row.remoteDisplayName?.trim() || kindLabel(row.remoteKind);
    if (!name) continue;
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** Distinct Inhaber on one bank login — keeps two Revolut consents visually apart. */
export function bankAisVendorGroupHolderLabels(
  connections: readonly Pick<BankAisConnectionRow, "remoteHolderName">[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const row of connections) {
    const name = usableAisOwnerLabel(row.remoteHolderName);
    if (!name) continue;
    const key = name.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/**
 * Masked IBAN only when this login has exactly one. Many remotes (VR Bank)
 * omit IBANs — listing them would turn a bank row into an account list.
 */
export function bankAisVendorGroupUniqueIban(
  connections: readonly Pick<BankAisConnectionRow, "ibanMasked">[],
): string | null {
  const seen = new Set<string>();
  let unique: string | null = null;
  for (const row of connections) {
    const iban = row.ibanMasked?.replace(/\s+/g, "").trim();
    if (!iban) continue;
    const key = iban.toLocaleUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (seen.size > 1) return null;
    unique = iban;
  }
  return unique;
}

/** Recap second line: Inhaber, then the single IBAN when that login is one account. */
export function formatBankAisReturnSyncBankMeta(
  connections: readonly Pick<
    BankAisConnectionRow,
    "remoteHolderName" | "ibanMasked"
  >[],
): string | null {
  const parts = [
    ...bankAisVendorGroupHolderLabels(connections),
    bankAisVendorGroupUniqueIban(connections),
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : null;
}

const SYNC_WHISPER_JUST_NOW_MS = 3 * 60_000;

/** List chrome: “just now” under 3 min, else the usual date+time. */
export function formatBankAisSyncWhisper(
  iso: string | null | undefined,
  now: Date,
  formatLocale: string,
  labels: { justNow: string },
): string | null {
  const raw = iso?.trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  const delta = now.getTime() - parsed.getTime();
  if (delta >= 0 && delta < SYNC_WHISPER_JUST_NOW_MS) {
    return labels.justNow.trim() || null;
  }
  const stamped = formatDateTime(parsed, formatLocale);
  return stamped === "—" ? null : stamped;
}

/** Integrations identity: collapse 3+ Inhaber to a count. */
export function formatBankAisIntegrationsIdentity(input: {
  connections: readonly Pick<
    BankAisConnectionRow,
    "remoteHolderName" | "ibanMasked"
  >[];
  peopleCount?: (n: number) => string;
}): string | null {
  const holders = bankAisVendorGroupHolderLabels(input.connections);
  if (holders.length >= 3 && input.peopleCount) {
    const label = input.peopleCount(holders.length).trim();
    return label || formatBankAisReturnSyncBankMeta(input.connections);
  }
  return formatBankAisReturnSyncBankMeta(input.connections);
}

/** Integrations row: identity, then renew/expiry or last sync — not a remote count. */
export function formatBankAisIntegrationsRowMeta(input: {
  connections: readonly Pick<
    BankAisConnectionRow,
    "remoteHolderName" | "ibanMasked"
  >[];
  attentionLabel?: string | null;
  syncedAt?: string | null;
  peopleCount?: (n: number) => string;
}): string | null {
  const parts = [
    formatBankAisIntegrationsIdentity({
      connections: input.connections,
      peopleCount: input.peopleCount,
    }),
    input.attentionLabel?.trim() || input.syncedAt?.trim() || null,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** Bank name + Inhaber so two Revolut consents are distinct in aria. */
export function formatBankAisVendorGroupActionLabel(
  bankName: string,
  connections: readonly Pick<BankAisConnectionRow, "remoteHolderName">[],
): string {
  const name = bankName.trim();
  const holders = bankAisVendorGroupHolderLabels(connections);
  if (holders.length === 0) return name;
  return name ? `${name} · ${holders.join(" · ")}` : holders.join(" · ");
}

export function bankAisHubPresentation(
  connection: BankAisConnectionRow | null,
  now: Date = new Date(),
): BankAisHubPresentation {
  if (!connection) return { kind: "none", tone: "idle" };
  if (connection.status === "revoked") return { kind: "none", tone: "idle" };
  if (connection.status === "pending") return { kind: "pending", tone: "warn" };
  if (
    connection.status === "expired" ||
    isBankAisAccessExpired(connection.accessExpiresAt, now)
  ) {
    return { kind: "expired", tone: "warn" };
  }
  if (connection.status === "error") return { kind: "error", tone: "warn" };
  if (
    connection.status === "linked" &&
    bankAisIsSignInMarker(connection.lastError) &&
    !bankAisDisplayError(connection.lastError)
  ) {
    return { kind: "signIn", tone: "warn" };
  }
  if (bankAisNeedsReauthSoon(connection.accessExpiresAt, now)) {
    return { kind: "reauth", tone: "warn" };
  }
  if (connection.status === "linked") {
    // Tape notes (`bankais.depot.tape:…` + legacy English) are not consent errors.
    if (
      bankAisDisplayError(connection.lastError) &&
      !bankAisIsDepotTapeLastError(connection.lastError)
    ) {
      return { kind: "error", tone: "warn" };
    }
    return { kind: "linked", tone: "ok" };
  }
  return { kind: "error", tone: "warn" };
}
