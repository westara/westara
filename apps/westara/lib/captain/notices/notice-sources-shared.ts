/**
 * Notice drafts from states the app already has.
 * No dates are invented: raisedAt comes from the connection row.
 */

import { showPaymentFailedCallout } from "@/lib/billing/subscriptions-shared";
import {
  bankAisDisplayError,
  bankAisIsDepotTapeLastErrorMarker,
  bankAisIsSignInMarker,
  bankAisNeedsReauthSoon,
  isBankAisAccessExpired,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  NOTICE_PRIORITY,
  type NoticeCopyKey,
  type NoticeDraft,
  type NoticeIcon,
  type NoticeKind,
  type NoticePlacement,
  type NoticeReauthPhase,
  type NoticeSyncCause,
} from "@/lib/captain/notices/notices-shared";

export type NoticeSurface =
  | "accounts"
  | "bridge"
  | "integrations"
  | "billing"
  | "import"
  | "budget"
  | "spend"
  | "contracts";

export type NoticeBankConnection = {
  id: string;
  accountId: string | null;
  status: string;
  institutionName: string | null;
  accessExpiresAt: string | null;
  lastError: string | null;
  updatedAt: string;
  createdAt: string;
  /** AISP id. Missing or unknown stays out of the sentence. */
  provider?: string | null;
  /** Permanent aggregator login. Product rows of one bank share this. */
  vendorConnectionId?: string | null;
  /** Session id when the vendor login is not stored yet. */
  requisitionId?: string | null;
};

export type NoticeAccountRef = {
  id: string;
  institutionName: string | null;
  connectionStatus: string;
  hasEtoroConnect?: boolean;
};

/** Dev screenshots. Ignored when NODE_ENV is production. */
export function isNoticeFixtureEnabled(
  nodeEnv: string | undefined,
  flag: string | null | undefined,
): boolean {
  return nodeEnv !== "production" && flag === "1";
}

function raisedAtFrom(updatedAt: string, createdAt: string): number {
  const updated = Date.parse(updatedAt);
  if (Number.isFinite(updated)) return updated;
  const created = Date.parse(createdAt);
  return Number.isFinite(created) ? created : 0;
}

function institutionName(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function draft(input: {
  id: string;
  kind: NoticeKind;
  priority: number;
  placement: NoticePlacement;
  raisedAt: number;
  urgent: boolean;
  icon: NoticeIcon;
  copyKey: NoticeCopyKey;
  name?: string;
  connectionId?: string;
  accountId?: string;
  reauthPhase?: NoticeReauthPhase;
  syncCause?: NoticeSyncCause;
  providerLabel?: string;
  opensAccount?: boolean;
}): NoticeDraft {
  return input;
}

/** Name finAPI only for finAPI. BANKSapi and GoCardless name themselves. */
export function noticeProviderLabel(
  provider: string | null | undefined,
): string | undefined {
  if (provider === "finapi") return "finAPI GmbH";
  if (provider === "banksapi") return "BANKSapi";
  if (provider === "gocardless") return "GoCardless";
  return undefined;
}

function reauthPhaseFor(
  connection: Pick<NoticeBankConnection, "status" | "accessExpiresAt">,
  now: Date,
): NoticeReauthPhase {
  if (
    connection.status === "expired" ||
    isBankAisAccessExpired(connection.accessExpiresAt, now)
  ) {
    return "ended";
  }
  return "soon";
}

/** No-data sentences only for the stored empty-fetch errors. */
export function noticeSyncCauseFor(
  lastError: string | null | undefined,
): NoticeSyncCause {
  const visible = bankAisDisplayError(lastError)?.toLowerCase() ?? "";
  if (
    visible.includes("did not return data") ||
    visible.includes("did not return bookings")
  ) {
    return "empty";
  }
  return "failed";
}

/** Stable file key so a snooze does not cover the next import. */
export function noticeImportFileId(file: {
  name: string;
  size: number;
  lastModified: number;
}): string {
  const name = file.name.trim().replace(/[^\w.\- ()]+/gu, "_") || "file";
  return `${file.size}.${file.lastModified}.${name}`;
}

function noticeHouseholdScope(householdId: string | null | undefined): string {
  const trimmed = householdId?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : "personal";
}

/**
 * Same order as the bank hub: revoked and pending stay quiet,
 * expired and sign-in ask for consent, a real fetch error asks to reload.
 */
export function bankConnectionNoticeKind(
  connection: Pick<
    NoticeBankConnection,
    "status" | "accessExpiresAt" | "lastError"
  >,
  now: Date,
): "reauth" | "sync" | null {
  if (connection.status === "revoked" || connection.status === "pending") {
    return null;
  }
  if (
    connection.status === "expired" ||
    isBankAisAccessExpired(connection.accessExpiresAt, now)
  ) {
    return "reauth";
  }
  if (connection.status === "error") return "sync";
  if (
    connection.status === "linked" &&
    bankAisIsSignInMarker(connection.lastError) &&
    !bankAisDisplayError(connection.lastError)
  ) {
    return "reauth";
  }
  if (bankAisNeedsReauthSoon(connection.accessExpiresAt, now)) return "reauth";
  if (connection.status === "linked") {
    if (
      bankAisDisplayError(connection.lastError) &&
      !bankAisIsDepotTapeLastErrorMarker(connection.lastError)
    ) {
      return "sync";
    }
    return null;
  }
  return connection.status ? "sync" : null;
}

export function bankConnectionNoticeDraft(
  connection: NoticeBankConnection,
  now: Date,
): NoticeDraft | null {
  const kind = bankConnectionNoticeKind(connection, now);
  if (!kind) return null;
  const name = institutionName(connection.institutionName);
  const providerLabel = noticeProviderLabel(connection.provider);
  return draft({
    id:
      kind === "reauth"
        ? `bank.reauth.${connection.id}`
        : `bank.sync.${connection.id}`,
    kind: "action",
    priority: kind === "reauth" ? NOTICE_PRIORITY.reauth : NOTICE_PRIORITY.sync,
    placement: "banner",
    raisedAt: raisedAtFrom(connection.updatedAt, connection.createdAt),
    urgent: true,
    icon: kind === "reauth" ? "alert" : "refresh",
    copyKey: kind,
    ...(name ? { name } : {}),
    connectionId: connection.id,
    ...(connection.accountId ? { accountId: connection.accountId } : {}),
    ...(kind === "reauth"
      ? {
          reauthPhase: reauthPhaseFor(connection, now),
          ...(providerLabel ? { providerLabel } : {}),
        }
      : { syncCause: noticeSyncCauseFor(connection.lastError) }),
  });
}

/** Provider, then the vendor login, the requisition, or this row. */
function bankConnectionLoginKey(connection: NoticeBankConnection): string {
  const provider = connection.provider?.trim() ?? "";
  const vendor = connection.vendorConnectionId?.trim() ?? "";
  const requisition = connection.requisitionId?.trim() ?? "";
  const id = connection.id.trim();
  return `${provider}:${vendor || requisition || id}`;
}

function bankLoginNoticeId(kind: "reauth" | "sync", loginKey: string): string {
  const safe = loginKey.replace(/[^\w.:-]/gu, "_");
  return `bank.${kind}.login.${safe}`;
}

function strongestLoginNoticeKind(
  rows: readonly NoticeBankConnection[],
  now: Date,
): "reauth" | "sync" | null {
  let sync = false;
  for (const row of rows) {
    const kind = bankConnectionNoticeKind(row, now);
    if (kind === "reauth") return "reauth";
    if (kind === "sync") sync = true;
  }
  return sync ? "sync" : null;
}

/** Prefer a row that already points at an account, then the oldest. */
function pickLoginRepresentative(
  rows: readonly NoticeBankConnection[],
): NoticeBankConnection | null {
  let best: NoticeBankConnection | null = null;
  for (const row of rows) {
    if (!best) {
      best = row;
      continue;
    }
    const bestAccount = Boolean(best.accountId);
    const rowAccount = Boolean(row.accountId);
    if (rowAccount !== bestAccount) {
      if (rowAccount) best = row;
      continue;
    }
    const bestRaised = raisedAtFrom(best.updatedAt, best.createdAt);
    const rowRaised = raisedAtFrom(row.updatedAt, row.createdAt);
    if (
      rowRaised < bestRaised ||
      (rowRaised === bestRaised && row.id < best.id)
    ) {
      best = row;
    }
  }
  return best;
}

function earliestRaisedAt(rows: readonly NoticeBankConnection[]): number {
  let min = Number.POSITIVE_INFINITY;
  for (const row of rows) {
    const raised = raisedAtFrom(row.updatedAt, row.createdAt);
    if (raised < min) min = raised;
  }
  return Number.isFinite(min) ? min : 0;
}

/** Holen can retry linked and failed products. Revoked and pending stay out. */
function loginRetryConnectionIds(
  rows: readonly NoticeBankConnection[],
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.status === "revoked" || row.status === "pending") continue;
    const id = row.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

function groupConnectionsByLogin(
  connections: readonly NoticeBankConnection[],
): NoticeBankConnection[][] {
  const groups = new Map<string, NoticeBankConnection[]>();
  for (const connection of connections) {
    const key = bankConnectionLoginKey(connection);
    const group = groups.get(key);
    if (group) group.push(connection);
    else groups.set(key, [connection]);
  }
  return [...groups.values()];
}

/**
 * One notice per bank login. The id does not follow which product row
 * is the representative, so Später covers the whole login.
 */
export function bankLoginNoticeDraft(
  rows: readonly NoticeBankConnection[],
  now: Date,
): NoticeDraft | null {
  const kind = strongestLoginNoticeKind(rows, now);
  if (!kind) return null;
  const candidates = rows.filter(
    (row) => bankConnectionNoticeKind(row, now) === kind,
  );
  const representative = pickLoginRepresentative(candidates);
  if (!representative) return null;
  const base = bankConnectionNoticeDraft(representative, now);
  if (!base) return null;
  const connectionIds = loginRetryConnectionIds(rows);
  return {
    ...base,
    id: bankLoginNoticeId(kind, bankConnectionLoginKey(representative)),
    raisedAt: earliestRaisedAt(rows),
    connectionId: representative.id,
    ...(kind === "sync"
      ? {
          connectionIds:
            connectionIds.length > 0 ? connectionIds : [representative.id],
        }
      : {}),
  };
}

export function accountSyncNoticeDraft(
  account: NoticeAccountRef,
  coveredAccountIds: ReadonlySet<string>,
  connectionId?: string,
): NoticeDraft | null {
  if (account.connectionStatus !== "error") return null;
  if (coveredAccountIds.has(account.id)) return null;
  const name = institutionName(account.institutionName);
  const loginId = connectionId?.trim() || undefined;
  return draft({
    id: `account.sync.${account.id}`,
    kind: "action",
    priority: NOTICE_PRIORITY.sync,
    placement: "banner",
    raisedAt: 0,
    urgent: true,
    icon: "refresh",
    copyKey: "sync",
    syncCause: "failed",
    ...(name ? { name } : {}),
    accountId: account.id,
    ...(loginId ? { connectionId: loginId } : { opensAccount: true }),
  });
}

/** A linked login can run the same Holen retry. Revoked and pending cannot. */
function linkedConnectionIdForAccount(
  accountId: string,
  connections: readonly NoticeBankConnection[],
): string | undefined {
  return connections.find(
    (connection) =>
      connection.accountId === accountId && connection.status === "linked",
  )?.id;
}

export function etoroHintDraft(
  accounts: readonly Pick<NoticeAccountRef, "hasEtoroConnect">[],
  householdId: string | null,
): NoticeDraft | null {
  if (!accounts.some((account) => account.hasEtoroConnect)) return null;
  return draft({
    id: `hint.etoro.${noticeHouseholdScope(householdId)}`,
    kind: "hint",
    priority: NOTICE_PRIORITY.etoro,
    placement: "inline",
    raisedAt: 0,
    urgent: false,
    icon: "key",
    copyKey: "etoro",
  });
}

export function accountsSurfaceNoticeDrafts(input: {
  connections: readonly NoticeBankConnection[];
  accounts: readonly NoticeAccountRef[];
  now: Date;
  householdId: string | null;
}): NoticeDraft[] {
  const bank: NoticeDraft[] = [];
  const draftedLoginKeys = new Set<string>();
  for (const rows of groupConnectionsByLogin(input.connections)) {
    const item = bankLoginNoticeDraft(rows, input.now);
    if (!item) continue;
    bank.push(item);
    const head = rows[0];
    if (head) draftedLoginKeys.add(bankConnectionLoginKey(head));
  }
  const covered = new Set<string>();
  for (const connection of input.connections) {
    if (!connection.accountId) continue;
    if (!draftedLoginKeys.has(bankConnectionLoginKey(connection))) continue;
    covered.add(connection.accountId);
  }
  const accountDrafts = input.accounts
    .map((account) =>
      accountSyncNoticeDraft(
        account,
        covered,
        linkedConnectionIdForAccount(account.id, input.connections),
      ),
    )
    .filter((item): item is NoticeDraft => item != null);
  const etoro = etoroHintDraft(input.accounts, input.householdId);
  return [...bank, ...accountDrafts, ...(etoro ? [etoro] : [])];
}

export function bridgeNoticeDrafts(
  hasWatchOnly: boolean,
  householdId: string | null,
): NoticeDraft[] {
  if (!hasWatchOnly) return [];
  return [
    draft({
      id: `hint.btc.${noticeHouseholdScope(householdId)}`,
      kind: "hint",
      priority: NOTICE_PRIORITY.btc,
      placement: "slot",
      raisedAt: 0,
      urgent: false,
      icon: "info",
      copyKey: "btc",
    }),
  ];
}

export function billingNoticeDrafts(input: {
  isOwner: boolean;
  planId: string;
  subscriptionStatus: string | null;
  householdId: string;
}): NoticeDraft[] {
  const householdId = input.householdId.trim();
  if (!input.isOwner || !householdId) return [];
  const drafts: NoticeDraft[] = [];
  if (showPaymentFailedCallout(input.subscriptionStatus)) {
    drafts.push(
      draft({
        id: `billing.payment.${householdId}`,
        kind: "action",
        priority: NOTICE_PRIORITY.payment,
        placement: "inline",
        raisedAt: 0,
        urgent: true,
        icon: "card",
        copyKey: "payment",
      }),
    );
  }
  if (input.planId !== "saas_family") {
    drafts.push(
      draft({
        id: `billing.family.${householdId}`,
        kind: "hint",
        priority: NOTICE_PRIORITY.family,
        placement: "inline",
        raisedAt: 0,
        urgent: false,
        icon: "people",
        copyKey: "family",
      }),
    );
  }
  return drafts;
}

export function importNoticeDrafts(input: {
  step: string;
  issueCount: number;
  fileId: string;
}): NoticeDraft[] {
  const fileId = input.fileId.trim();
  const reviewing = input.step === "inspect" || input.step === "confirm";
  if (!reviewing || input.issueCount <= 0 || !fileId) return [];
  return [
    draft({
      id: `import.review.${fileId}`,
      kind: "action",
      priority: NOTICE_PRIORITY.importReview,
      placement: "banner",
      raisedAt: 0,
      urgent: false,
      icon: "rows",
      copyKey: "importReview",
    }),
    draft({
      id: `import.file.${fileId}`,
      kind: "hint",
      priority: NOTICE_PRIORITY.fileRead,
      placement: "toast",
      raisedAt: 0,
      urgent: false,
      icon: "file",
      copyKey: "file",
    }),
  ];
}

const FIXTURES: Record<NoticeSurface, readonly NoticeDraft[]> = {
  accounts: [
    draft({
      id: "fixture.accounts.sync",
      kind: "action",
      priority: NOTICE_PRIORITY.sync,
      placement: "banner",
      raisedAt: 0,
      urgent: true,
      icon: "refresh",
      copyKey: "sync",
      name: "Beispielbank",
    }),
    draft({
      id: "fixture.accounts.etoro",
      kind: "hint",
      priority: NOTICE_PRIORITY.etoro,
      placement: "inline",
      raisedAt: 0,
      urgent: false,
      icon: "key",
      copyKey: "etoro",
    }),
  ],
  bridge: [
    draft({
      id: "fixture.bridge.btc",
      kind: "hint",
      priority: NOTICE_PRIORITY.btc,
      placement: "slot",
      raisedAt: 0,
      urgent: false,
      icon: "info",
      copyKey: "btc",
    }),
  ],
  integrations: [
    draft({
      id: "fixture.integrations.reauth",
      kind: "action",
      priority: NOTICE_PRIORITY.reauth,
      placement: "banner",
      raisedAt: 0,
      urgent: true,
      icon: "alert",
      copyKey: "reauth",
      name: "Beispielbank",
    }),
    draft({
      id: "fixture.integrations.etoro",
      kind: "hint",
      priority: NOTICE_PRIORITY.etoro,
      placement: "inline",
      raisedAt: 0,
      urgent: false,
      icon: "key",
      copyKey: "etoro",
    }),
  ],
  billing: [
    draft({
      id: "fixture.billing.payment",
      kind: "action",
      priority: NOTICE_PRIORITY.payment,
      placement: "inline",
      raisedAt: 0,
      urgent: true,
      icon: "card",
      copyKey: "payment",
    }),
    draft({
      id: "fixture.billing.family",
      kind: "hint",
      priority: NOTICE_PRIORITY.family,
      placement: "inline",
      raisedAt: 0,
      urgent: false,
      icon: "people",
      copyKey: "family",
    }),
  ],
  budget: [],
  spend: [],
  contracts: [],
  import: [
    draft({
      id: "fixture.import.review",
      kind: "action",
      priority: NOTICE_PRIORITY.importReview,
      placement: "banner",
      raisedAt: 0,
      urgent: false,
      icon: "rows",
      copyKey: "importReview",
    }),
    draft({
      id: "fixture.import.file",
      kind: "hint",
      priority: NOTICE_PRIORITY.fileRead,
      placement: "toast",
      raisedAt: 0,
      urgent: false,
      icon: "file",
      copyKey: "file",
    }),
  ],
};

/** Adds a fixture only when that kind and copy are not already present. */
export function withNoticeFixture(
  surface: NoticeSurface,
  drafts: readonly NoticeDraft[],
  enabled: boolean,
): NoticeDraft[] {
  if (!enabled) return [...drafts];
  const present = new Set(drafts.map((item) => `${item.kind}:${item.copyKey}`));
  const extra = FIXTURES[surface].filter(
    (item) => !present.has(`${item.kind}:${item.copyKey}`),
  );
  return [...drafts, ...extra];
}
