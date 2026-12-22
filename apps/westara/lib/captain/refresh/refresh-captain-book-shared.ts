/**
 * Composed header / palette refresh — prices (and FX inside that job) plus
 * connected books.
 *
 * **Header ↻** on every route, and palette **Kurse und Konten aktualisieren**:
 * prices, due AIS, and direct brokers. Keyboard `R` and palette
 * **Kurse aktualisieren** stay prices-only.
 *
 * **TTL (one number per rail)** — cron and the due snapshot.
 * - AIS cash/depot: 6h. An explicit click still waits out this window
 *   so it does not reopen bank consent.
 * - eToro, WealthAPI, IBKR: 6h for the due snapshot. An explicit click
 *   fetches every live direct broker anyway (`explicitBrokers`).
 * - BTC watch: 15m reserved. **Not collected** — no list-status API.
 *   BTC Holen stays on the Konto hub until a list-status exists.
 * - Prices: never skip on an explicit click
 *
 * **Due stamp:** `lastSyncedAt` on the connection public row.
 * That field is the last **successful** Holen (AIS stamps on vendor
 * `updated` / `sca` after persist; brokers stamp a finished sync).
 * Failed attempts do not stamp → stay due. `null` / invalid → due.
 * Last attempt time is not a field and is not used.
 *
 * **Household:** connection list and Holen POSTs use the page `?person=`
 * (Me / person / All). Connections are person-owned. All is a **read
 * union**. Each Holen POST still goes through the existing sync route,
 * which remaps the write to the connection owner — never
 * `withUserDb(otherMember)`. A member cannot write another member’s
 * book (403 → failed Holen).
 *
 * **First paint / cache:** palette visibility uses a session snapshot
 * keyed by person filter. SSR / person mismatch / not yet fetched →
 * `unknown` (still offer the command). Click always refetches status
 * before deciding due — never Holen from a stale `lastSyncedAt`.
 * Snapshot max age 60s applies only to skipping the *visibility* refetch
 * on palette open.
 */

import type {
  BankAisConnectionRow,
  BankAisPlatformStatus,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  bankAisRemoteIsLiveFeed,
  buildBankAisAccountsWhisper,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import type { EtoroConnectConnectionPublic } from "@/lib/captain/etoro-connect/etoro-connect-shared";
import type { IbkrConnectConnectionPublic } from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import type { WealthapiConnectConnectionPublic } from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import {
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export const REFRESH_BOOK_PALETTE_ACTION_ID = "refresh-book";
export const REFRESH_PRICES_PALETTE_ACTION_ID = "refresh-prices";

/** Skip Holen when last successful stamp is newer than this. */
export const REFRESH_BOOK_TTL_MS = {
  ais: 6 * 60 * 60 * 1000,
  etoro: 6 * 60 * 60 * 1000,
  wealthapi: 6 * 60 * 60 * 1000,
  ibkr: 6 * 60 * 60 * 1000,
  btcWatch: 15 * 60 * 1000,
} as const;

/**
 * Rails the composed path may treat as due. BTC watch is reserved in
 * `REFRESH_BOOK_TTL_MS` but must not enter the due / live set until a
 * list-status exists.
 */
export const REFRESH_BOOK_COLLECTED_RAILS = [
  "ais",
  "etoro",
  "wealthapi",
  "ibkr",
] as const satisfies readonly (keyof typeof REFRESH_BOOK_TTL_MS)[];

/**
 * Direct broker books. An explicit header or palette click fetches these
 * even inside the 6h TTL. AIS is not in this set.
 */
export const REFRESH_BOOK_EXPLICIT_BROKER_RAILS = [
  "etoro",
  "wealthapi",
  "ibkr",
] as const satisfies readonly RefreshBookCollectedRail[];

/** Palette-open visibility refetch only — Holen due always uses a live GET. */
export const REFRESH_BOOK_SNAPSHOT_MAX_AGE_MS = 60_000;

export type RefreshBookRail = keyof typeof REFRESH_BOOK_TTL_MS;
export type RefreshBookCollectedRail =
  (typeof REFRESH_BOOK_COLLECTED_RAILS)[number];

export function isRefreshBookCollectedRail(
  rail: RefreshBookRail,
): rail is RefreshBookCollectedRail {
  return (REFRESH_BOOK_COLLECTED_RAILS as readonly RefreshBookRail[]).includes(
    rail,
  );
}

/** Übersicht (`/bridge`). `/` lands on the same shell. */
export function isCaptainOverviewPath(pathname: string): boolean {
  const path = (pathname.split("?")[0] || "/").replace(/\/+$/, "") || "/";
  return path === "/bridge" || path === "/" || path.startsWith("/bridge/");
}

/**
 * Header ↻ composes prices + connections on every route.
 * Keyboard `R` does not call this.
 */
export function barRefreshClickComposes(_pathname: string): boolean {
  return true;
}

export function barRefreshActionTitle(input: {
  compose: boolean;
  refreshing: boolean;
  pricesTitle: string;
  bookTitle: string;
  refreshingLabel: string;
}): string {
  if (input.refreshing) return input.refreshingLabel;
  return input.compose ? input.bookTitle : input.pricesTitle;
}

/**
 * Header ↻ scope hint. Names IBKR only when IBKR Flex new connects are
 * effectively on (Ops / env / ready, resolved server-side), so the hint
 * never promises a broker the app does not offer.
 */
export function barRefreshBookScopeHint(input: {
  ibkrConnectOffered: boolean;
  withIbkr: string;
  withoutIbkr: string;
}): string {
  return input.ibkrConnectOffered ? input.withIbkr : input.withoutIbkr;
}

export type RefreshBookConnection = {
  id: string;
  rail: RefreshBookRail;
  /** Last successful Holen ISO stamp. Null = never succeeded. */
  lastSyncedAt: string | null;
  live: boolean;
  holenEnabled: boolean;
};

export type RefreshBookSnapshotStatus = "unknown" | "ready";

export type RefreshBookDueView = {
  status: RefreshBookSnapshotStatus;
  personKey: string;
  liveCount: number;
  dueCount: number;
};

export type RefreshBookDueSnapshot = {
  personKey: string;
  fetchedAt: number;
  liveCount: number;
  dueCount: number;
  connections: RefreshBookConnection[];
};

export type RefreshCaptainBookPlan = {
  runPrices: boolean;
  due: RefreshBookConnection[];
  skippedFresh: number;
  liveCount: number;
  nothingToDo: boolean;
};

export type RefreshBookStatusPayload = {
  ais?: Pick<BankAisPlatformStatus, "connections" | "syncProviders"> | null;
  etoro?: {
    connections?: EtoroConnectConnectionPublic[] | null;
    syncEnabled?: boolean;
  } | null;
  wealthapi?: {
    connections?: WealthapiConnectConnectionPublic[] | null;
    syncEnabled?: boolean;
  } | null;
  ibkr?: {
    connections?: IbkrConnectConnectionPublic[] | null;
    syncEnabled?: boolean;
  } | null;
};

const BROKER_LIVE = new Set(["active", "error"]);

export function refreshBookTtlMs(rail: RefreshBookRail): number {
  return REFRESH_BOOK_TTL_MS[rail];
}

/**
 * Person-filter key for the due snapshot. Missing → `all`
 * (same as `parseHouseholdPersonFilter`).
 */
export function refreshBookPersonKey(
  person: string | null | undefined,
): string {
  return serializeHouseholdPersonFilter(parseHouseholdPersonFilter(person));
}

/** Read the key from a URL search string (`?person=me` or `person=uuid`). */
export function refreshBookPersonKeyFromSearch(
  search: string | null | undefined,
): string {
  const raw = search?.trim() ?? "";
  if (!raw) return refreshBookPersonKey(null);
  const params = new URLSearchParams(raw.startsWith("?") ? raw.slice(1) : raw);
  return refreshBookPersonKey(params.get("person"));
}

export function isRefreshBookConnectionDue(
  lastSyncedAt: string | null | undefined,
  ttlMs: number,
  now: Date,
): boolean {
  const raw = lastSyncedAt?.trim();
  if (!raw) return true;
  const at = Date.parse(raw);
  if (!Number.isFinite(at)) return true;
  return now.getTime() - at > ttlMs;
}

export function selectDueRefreshBookConnections(
  connections: readonly RefreshBookConnection[],
  now: Date,
): RefreshBookConnection[] {
  const due: RefreshBookConnection[] = [];
  for (const row of connections) {
    if (!isRefreshBookCollectedRail(row.rail)) continue;
    if (!row.live || !row.holenEnabled) continue;
    if (
      isRefreshBookConnectionDue(
        row.lastSyncedAt,
        refreshBookTtlMs(row.rail),
        now,
      )
    ) {
      due.push(row);
    }
  }
  return due;
}

export function countFreshRefreshBookConnections(
  connections: readonly RefreshBookConnection[],
  now: Date,
): number {
  let n = 0;
  for (const row of connections) {
    if (!isRefreshBookCollectedRail(row.rail)) continue;
    if (!row.live || !row.holenEnabled) continue;
    if (
      !isRefreshBookConnectionDue(
        row.lastSyncedAt,
        refreshBookTtlMs(row.rail),
        now,
      )
    ) {
      n += 1;
    }
  }
  return n;
}

export function countLiveRefreshBookConnections(
  connections: readonly RefreshBookConnection[],
): number {
  let n = 0;
  for (const row of connections) {
    if (!isRefreshBookCollectedRail(row.rail)) continue;
    if (row.live) n += 1;
  }
  return n;
}

/**
 * Empty-fleet / cash-only:
 * - has fleet → always offer (prices path)
 * - snapshot unknown (first paint / person mismatch) → offer (optimistic)
 * - ready + live connections (AIS/broker) → offer; prices skip, Holen due
 * - ready + no live + no fleet → hide
 */
export function shouldOfferRefreshBookCommand(input: {
  hasFleetData: boolean;
  snapshotStatus: RefreshBookSnapshotStatus;
  liveCount: number;
}): boolean {
  if (input.hasFleetData) return true;
  if (input.snapshotStatus === "unknown") return true;
  return input.liveCount > 0;
}

export function refreshBookDueView(
  snapshot: RefreshBookDueSnapshot | null,
  personKey: string,
): RefreshBookDueView {
  if (!snapshot || snapshot.personKey !== personKey) {
    return {
      status: "unknown",
      personKey,
      liveCount: 0,
      dueCount: 0,
    };
  }
  return {
    status: "ready",
    personKey,
    liveCount: snapshot.liveCount,
    dueCount: snapshot.dueCount,
  };
}

export function isRefreshBookSnapshotFresh(
  snapshot: RefreshBookDueSnapshot | null,
  personKey: string,
  nowMs: number,
): boolean {
  if (!snapshot || snapshot.personKey !== personKey) return false;
  return nowMs - snapshot.fetchedAt < REFRESH_BOOK_SNAPSHOT_MAX_AGE_MS;
}

const EXPLICIT_BROKER_RAILS = new Set<RefreshBookRail>(
  REFRESH_BOOK_EXPLICIT_BROKER_RAILS,
);

/**
 * Explicit header / palette click: every live direct broker, plus AIS only
 * when the 6h stamp is due.
 */
export function selectExplicitRefreshBookConnections(
  connections: readonly RefreshBookConnection[],
  now: Date,
): RefreshBookConnection[] {
  const due: RefreshBookConnection[] = [];
  for (const row of connections) {
    if (!isRefreshBookCollectedRail(row.rail)) continue;
    if (!row.live || !row.holenEnabled) continue;
    if (EXPLICIT_BROKER_RAILS.has(row.rail)) {
      due.push(row);
      continue;
    }
    if (
      isRefreshBookConnectionDue(
        row.lastSyncedAt,
        refreshBookTtlMs(row.rail),
        now,
      )
    ) {
      due.push(row);
    }
  }
  return due;
}

export function planRefreshCaptainBook(input: {
  hasFleetData: boolean;
  connections: readonly RefreshBookConnection[];
  now: Date;
  /**
   * Header and palette click. Direct brokers ignore the 6h TTL.
   * AIS stays due-only.
   */
  explicitBrokers?: boolean;
}): RefreshCaptainBookPlan {
  const due = input.explicitBrokers
    ? selectExplicitRefreshBookConnections(input.connections, input.now)
    : selectDueRefreshBookConnections(input.connections, input.now);
  const skippedFresh = countFreshRefreshBookConnections(
    input.connections,
    input.now,
  );
  const liveCount = countLiveRefreshBookConnections(input.connections);
  const runPrices = input.hasFleetData;
  return {
    runPrices,
    due,
    skippedFresh,
    liveCount,
    nothingToDo: !runPrices && due.length === 0,
  };
}

export function collectRefreshBookConnections(
  payload: RefreshBookStatusPayload,
  now: Date = new Date(),
): RefreshBookConnection[] {
  const out: RefreshBookConnection[] = [];
  const ais = payload.ais;
  if (ais?.connections) {
    const whisper = buildBankAisAccountsWhisper(
      ais.connections,
      now,
      ais.syncProviders,
    );
    const holenIds = new Set(whisper?.connectionIds ?? []);
    for (const row of ais.connections) {
      const live = bankAisRemoteIsLiveFeed(row, now);
      if (!live && !holenIds.has(row.id)) continue;
      out.push({
        id: row.id,
        rail: "ais",
        lastSyncedAt: row.lastSyncedAt,
        live,
        holenEnabled: holenIds.has(row.id),
      });
    }
  }

  const etoroSync = payload.etoro?.syncEnabled !== false;
  for (const row of payload.etoro?.connections ?? []) {
    if (!BROKER_LIVE.has(row.status)) continue;
    out.push({
      id: row.id,
      rail: "etoro",
      lastSyncedAt: row.lastSyncedAt,
      live: true,
      holenEnabled: etoroSync,
    });
  }

  const wealthSync = payload.wealthapi?.syncEnabled !== false;
  for (const row of payload.wealthapi?.connections ?? []) {
    if (!BROKER_LIVE.has(row.status)) continue;
    out.push({
      id: row.id,
      rail: "wealthapi",
      lastSyncedAt: row.lastSyncedAt,
      live: true,
      holenEnabled: wealthSync,
    });
  }

  const ibkrSync = payload.ibkr?.syncEnabled !== false;
  for (const row of payload.ibkr?.connections ?? []) {
    if (!BROKER_LIVE.has(row.status)) continue;
    out.push({
      id: row.id,
      rail: "ibkr",
      lastSyncedAt: row.lastSyncedAt,
      live: true,
      holenEnabled: ibkrSync,
    });
  }

  return out;
}

export function buildRefreshBookDueSnapshot(input: {
  personKey: string;
  connections: readonly RefreshBookConnection[];
  fetchedAt: number;
  now: Date;
}): RefreshBookDueSnapshot {
  return {
    personKey: input.personKey,
    fetchedAt: input.fetchedAt,
    liveCount: countLiveRefreshBookConnections(input.connections),
    dueCount: selectDueRefreshBookConnections(input.connections, input.now)
      .length,
    connections: [...input.connections],
  };
}

/** Test helper — keep AIS fixtures small and mapped. */
export function refreshBookAisFixture(
  patch: Partial<BankAisConnectionRow> & Pick<BankAisConnectionRow, "id">,
): BankAisConnectionRow {
  return {
    accountId: "cash-1",
    provider: "finapi",
    institutionId: "SPARKASSE_XXXX",
    institutionName: "Sparkasse",
    institutionLogoUrl: null,
    requisitionId: "req-1",
    vendorConnectionId: "vc-1",
    providerAccountId: "acc-1",
    ibanMasked: "DE89••••3000",
    remoteKind: "cash",
    remoteDisplayName: null,
    remoteHolderName: null,
    status: "linked",
    accessExpiresAt: "2026-11-01T00:00:00.000Z",
    lastSyncedAt: null,
    lastError: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-12T06:12:00.000Z",
    ...patch,
  };
}
