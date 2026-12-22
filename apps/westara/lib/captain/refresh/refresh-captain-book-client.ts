/**
 * Browser runner for the header and palette book refresh: live status GET,
 * then due AIS plus every live direct broker. Prices stay on
 * `useFleetRefresh` — this module does not toast.
 */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  getBankAisActualsSyncBusy,
  runBankAisActualsSync,
} from "@/lib/captain/bank-ais/bank-ais-actuals-sync-store-shared";
import {
  type BankAisHolenRun,
  runBankAisHolenSync,
} from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import type { BankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-shared";
import { dispatchBankAisRulesSuggest } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import {
  type EtoroConnectHolenRun,
  runEtoroConnectHolenSync,
} from "@/lib/captain/etoro-connect/etoro-connect-holen-shared";
import type { EtoroConnectConnectionPublic } from "@/lib/captain/etoro-connect/etoro-connect-shared";
import {
  type IbkrConnectHolenRun,
  runIbkrConnectHolenSync,
} from "@/lib/captain/ibkr-connect/ibkr-connect-holen-shared";
import type { IbkrConnectConnectionPublic } from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import {
  getRefreshBookDueSnapshot,
  setRefreshBookDueSnapshot,
} from "@/lib/captain/refresh/refresh-captain-book-due-store-shared";
import {
  buildRefreshBookDueSnapshot,
  collectRefreshBookConnections,
  isRefreshBookSnapshotFresh,
  planRefreshCaptainBook,
  type RefreshBookConnection,
  type RefreshBookDueSnapshot,
  type RefreshBookStatusPayload,
  type RefreshCaptainBookPlan,
  refreshBookPersonKey,
  refreshBookPersonKeyFromSearch,
} from "@/lib/captain/refresh/refresh-captain-book-shared";
import {
  runWealthapiConnectHolenSync,
  type WealthapiConnectHolenRun,
} from "@/lib/captain/wealthapi-connect/wealthapi-connect-holen-shared";
import type { WealthapiConnectConnectionPublic } from "@/lib/captain/wealthapi-connect/wealthapi-connect-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type RefreshBookHolenResult = {
  ais: BankAisHolenRun | null;
  aisError: unknown;
  etoro: EtoroConnectHolenRun | null;
  etoroError: unknown;
  wealthapi: WealthapiConnectHolenRun | null;
  wealthapiError: unknown;
  ibkr: IbkrConnectHolenRun | null;
  ibkrError: unknown;
  skippedBusy: boolean;
};

export type RefreshCaptainBookRun = {
  plan: RefreshCaptainBookPlan;
  holen: RefreshBookHolenResult | null;
};

/**
 * Header “accounts updated” only after a rail fetched cleanly.
 * A thrown rail error, an AIS `failedCount`, or a broker `anyPartial`
 * is not a success: the rail toast already says what failed.
 */
export function refreshBookHolenAnnouncesAccountsUpdated(
  holen: RefreshBookHolenResult | null,
): boolean {
  if (!holen || holen.skippedBusy) return false;
  if (
    holen.aisError ||
    holen.etoroError ||
    holen.wealthapiError ||
    holen.ibkrError
  ) {
    return false;
  }
  if (holen.ais && holen.ais.failedCount > 0) return false;
  if (
    holen.etoro?.anyPartial ||
    holen.wealthapi?.anyPartial ||
    holen.ibkr?.anyPartial
  ) {
    return false;
  }
  return Boolean(holen.ais || holen.etoro || holen.wealthapi || holen.ibkr);
}

let holenInflight = false;

function pagePersonSearch(): string | null {
  if (typeof window === "undefined") return null;
  return window.location.search;
}

export function refreshBookPersonFromPage(): string {
  return refreshBookPersonKeyFromSearch(pagePersonSearch());
}

async function fetchRail<T>(
  path: string,
  person?: string | null,
): Promise<T | null> {
  try {
    return await captainFetchJson<T>(withHouseholdPersonQuery(path, person));
  } catch {
    return null;
  }
}

export async function fetchRefreshBookStatusPayload(
  person?: string | null,
): Promise<RefreshBookStatusPayload> {
  const [ais, etoro, wealthapi, ibkr] = await Promise.all([
    fetchRail<BankAisPlatformStatus>("/api/bank-ais/status", person),
    fetchRail<{
      connections?: EtoroConnectConnectionPublic[];
      syncEnabled?: boolean;
    }>("/api/etoro-connect/status", person),
    fetchRail<{
      connections?: WealthapiConnectConnectionPublic[];
      syncEnabled?: boolean;
    }>("/api/wealthapi-connect/status", person),
    fetchRail<{
      connections?: IbkrConnectConnectionPublic[];
      syncEnabled?: boolean;
    }>("/api/ibkr-connect/status", person),
  ]);
  return { ais, etoro, wealthapi, ibkr };
}

export function connectionsFromRefreshBookPayload(
  payload: RefreshBookStatusPayload,
  now: Date = new Date(),
): RefreshBookConnection[] {
  return collectRefreshBookConnections(payload, now);
}

export function rememberRefreshBookSnapshot(
  connections: readonly RefreshBookConnection[],
  now: Date = new Date(),
  person?: string | null,
): RefreshBookDueSnapshot {
  const personKey =
    person !== undefined
      ? refreshBookPersonKey(person)
      : refreshBookPersonFromPage();
  const next = buildRefreshBookDueSnapshot({
    personKey,
    connections,
    fetchedAt: now.getTime(),
    now,
  });
  setRefreshBookDueSnapshot(next);
  return next;
}

/**
 * Palette-open visibility hydrate. Skips GET when the snapshot for this
 * person is younger than 60s. Click path always calls `loadRefreshBookConnections`.
 */
export async function ensureRefreshBookDueSnapshot(
  now: Date = new Date(),
  person?: string | null,
): Promise<RefreshBookDueSnapshot> {
  const personKey =
    person !== undefined
      ? refreshBookPersonKey(person)
      : refreshBookPersonFromPage();
  const current = getRefreshBookDueSnapshot();
  if (isRefreshBookSnapshotFresh(current, personKey, now.getTime())) {
    return current as RefreshBookDueSnapshot;
  }
  const connections = await loadRefreshBookConnections(now, person);
  return rememberRefreshBookSnapshot(connections, now, person);
}

export async function loadRefreshBookConnections(
  now: Date = new Date(),
  person?: string | null,
): Promise<RefreshBookConnection[]> {
  const payload = await fetchRefreshBookStatusPayload(person);
  return connectionsFromRefreshBookPayload(payload, now);
}

function idsForRail(
  due: readonly RefreshBookConnection[],
  rail: RefreshBookConnection["rail"],
): string[] {
  return due.filter((row) => row.rail === rail).map((row) => row.id);
}

export async function runRefreshBookHolen(
  due: readonly RefreshBookConnection[],
): Promise<RefreshBookHolenResult> {
  const empty: RefreshBookHolenResult = {
    ais: null,
    aisError: null,
    etoro: null,
    etoroError: null,
    wealthapi: null,
    wealthapiError: null,
    ibkr: null,
    ibkrError: null,
    skippedBusy: false,
  };
  if (due.length === 0) return empty;
  if (holenInflight || getBankAisActualsSyncBusy()) {
    return { ...empty, skippedBusy: true };
  }

  holenInflight = true;
  const aisIds = idsForRail(due, "ais");
  const etoroIds = idsForRail(due, "etoro");
  const wealthIds = idsForRail(due, "wealthapi");
  const ibkrIds = idsForRail(due, "ibkr");

  const result: RefreshBookHolenResult = { ...empty };

  const work = async () => {
    const jobs: Array<Promise<void>> = [];
    if (aisIds.length > 0) {
      jobs.push(
        runBankAisHolenSync({
          connectionIds: aisIds,
          collectActualsIds: true,
        })
          .then((ais) => {
            result.ais = ais;
            dispatchBankAisRulesSuggest(ais.createdIds);
          })
          .catch((err: unknown) => {
            result.aisError = err;
          }),
      );
    }
    if (etoroIds.length > 0) {
      jobs.push(
        runEtoroConnectHolenSync(etoroIds.map((id) => ({ id })))
          .then((etoro) => {
            result.etoro = etoro;
          })
          .catch((err: unknown) => {
            result.etoroError = err;
          }),
      );
    }
    if (wealthIds.length > 0) {
      jobs.push(
        runWealthapiConnectHolenSync(wealthIds.map((id) => ({ id })))
          .then((wealthapi) => {
            result.wealthapi = wealthapi;
          })
          .catch((err: unknown) => {
            result.wealthapiError = err;
          }),
      );
    }
    if (ibkrIds.length > 0) {
      jobs.push(
        runIbkrConnectHolenSync(ibkrIds.map((id) => ({ id })))
          .then((ibkr) => {
            result.ibkr = ibkr;
          })
          .catch((err: unknown) => {
            result.ibkrError = err;
          }),
      );
    }
    await Promise.all(jobs);
  };

  try {
    const ran = await runBankAisActualsSync(work);
    if (!ran) return { ...empty, skippedBusy: true };
    return result;
  } finally {
    holenInflight = false;
  }
}

/**
 * Execute the Holen half of a plan. Caller runs prices first.
 * Always loads a **fresh** status list before selecting due.
 */
export async function executeRefreshCaptainBookHolen(input: {
  hasFleetData: boolean;
  now?: Date;
  person?: string | null;
}): Promise<RefreshCaptainBookRun> {
  const now = input.now ?? new Date();
  const connections = await loadRefreshBookConnections(now, input.person);
  rememberRefreshBookSnapshot(connections, now, input.person);
  const plan = planRefreshCaptainBook({
    hasFleetData: input.hasFleetData,
    connections,
    now,
    explicitBrokers: true,
  });
  if (plan.due.length === 0) {
    return { plan, holen: null };
  }
  const holen = await runRefreshBookHolen(plan.due);
  const after = await loadRefreshBookConnections(new Date(), input.person);
  rememberRefreshBookSnapshot(after, new Date(), input.person);
  return { plan, holen };
}

/** Tests only. */
export function resetRefreshBookHolenInflightForTests(): void {
  holenInflight = false;
}
