/**
 * Client-safe Open Banking presentation + return-landing helpers.
 * No vendor, DB, or React — Vitest + UI import this only.
 */

import {
  type BankAisDepotTapeNoteKind,
  bankAisDepotTapeIsIncompleteHistory,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import {
  accountCanAppearInBankAisMap,
  accountsForBankAisRemotePicker,
  type BankAisConnectionRow,
  type BankAisConnectScope,
  type BankAisRemoteKind,
  bankAisAccountCanHostRemoteKind,
  bankAisFirstAutoOpenMapRemoteId,
  bankAisIsMapped,
  bankAisNeedsAccountMap,
  bankAisRemoteFeedsActuals,
  parseAggregationConnectScope,
} from "@/lib/captain/bank-ais/bank-ais-shared";

export { bankAisDisplayBankName } from "@/lib/captain/bank-ais/bank-ais-display-name-shared";
export {
  accountsHeaderChipSkipsRefresh,
  BANK_AIS_INTEGRATIONS_PATH,
  BANK_AIS_OPEN_BANK_QUERY,
  type BankAisActualsWhisper,
  type BankAisDisplayRemote,
  type BankAisHubKind,
  type BankAisHubPresentation,
  type BankAisSyncCtaTone,
  bankAisConnectionForAccount,
  bankAisConnectionsForAccount,
  bankAisHubPresentation,
  bankAisIntegrationsOpenHref,
  bankAisRemoteIsLiveFeed,
  bankAisSyncCtaTone,
  bankAisVendorGroupAttentionKind,
  bankAisVendorGroupHolderLabels,
  bankAisVendorGroupNeedsRenew,
  bankAisVendorGroupProductLabels,
  bankAisVendorGroupUniqueIban,
  buildBankAisAccountsWhisper,
  buildBankAisActualsWhisper,
  buildBankAisLogbookWhisper,
  collapseBankAisDisplayRemotes,
  formatBankAisIntegrationsIdentity,
  formatBankAisIntegrationsRowMeta,
  formatBankAisReturnSyncBankMeta,
  formatBankAisSyncWhisper,
  formatBankAisVendorGroupActionLabel,
  summarizeBankAisAccountRemotes,
} from "@/lib/captain/bank-ais/bank-ais-hub-ui-shared";
export {
  BANK_AIS_COUNTRY_CODES,
  BANK_AIS_INSTITUTION_GROUP_PREFIX,
  BANK_AIS_INSTITUTION_SEARCH_MIN,
  BANK_AIS_VARIETY_CAP,
  BANK_AIS_VARIETY_HOME_SLOTS,
  BANK_AIS_VARIETY_INTL_SLOTS,
  BANK_AIS_VARIETY_SECONDARY_COUNTRY,
  BANK_AIS_VARIETY_SECONDARY_SLOTS,
  type BankAisCountryCode,
  type BankAisVarietyBucket,
  bankAisCatalogSearchQuery,
  bankAisCountryFromGroupName,
  bankAisGroupSearchQuery,
  bankAisInstitutionCountry,
  bankAisInstitutionGroupId,
  bankAisInstitutionPickerMeta,
  bankAisInstitutionSearchIsWide,
  bankAisRawSearchTokens,
  bankAisSearchTokens,
  bankAisVarietyBucket,
  bankAisVendorSearchToken,
  compactBankAisSearch,
  defaultBankAisCountryFromLocale,
  filterBankAisInstitutions,
  foldBankAisSearch,
  isBankAisInstitutionGroup,
  mixBankAisVariety,
  rankBankAisSearchResults,
} from "@/lib/captain/bank-ais/bank-ais-institution-picker-shared";

export {
  type AisDuplicateCashSibling,
  BANK_AIS_MAP_ACTIONS,
  type BankAisMapAction,
  type BankAisMapDraft,
  bankAisCardPlasticSkipIds,
  bankAisMapKindRank,
  bankAisMapShouldSuggestMerge,
  bankAisMapTakenAccountIds,
  bankAisMapTakenByIban,
  bankAisMapTakenCashName,
  bankAisPreferredHostTakesRemote,
  bankAisPreferredMapRemoteId,
  buildBankAisMapDraft,
  buildBankAisMapDraftWithCash,
  defaultBankAisMapAction,
  findAisDuplicateCashSibling,
  findAisDuplicateCashSiblings,
  firstFreeBankAisCashId,
  formatBankAisMergeRowMeta,
  isBankAisMapAction,
  listCaptainCashMatchingAisRemote,
  resolveAisPreferredAccountMode,
  resolveUnmappedBankAisMapDraft,
} from "@/lib/captain/bank-ais/bank-ais-map-draft-shared";

export const BANK_AIS_RETURN_TO_VALUES = [
  "accounts",
  "actuals",
  "integrations",
  "setup",
] as const;

export type BankAisReturnTo = (typeof BANK_AIS_RETURN_TO_VALUES)[number];

export const BANK_AIS_RETURN_OUTCOMES = [
  "linked",
  "ok",
  "pending",
  "error",
  "signin",
] as const;

export type BankAisReturnOutcome = (typeof BANK_AIS_RETURN_OUTCOMES)[number];

export const BANK_AIS_SANDBOX_INSTITUTION_ID = "SANDBOXFINANCE_SFIN0000";

/** Help & Learn — live-connect safety (SaaS AIS only). */
export const BANK_AIS_SAFETY_HELP_ITEM = "security-open-banking";
export const BANK_AIS_SAFETY_HELP_HREF = `/help?item=${BANK_AIS_SAFETY_HELP_ITEM}`;
export const BANK_AIS_ASSIGN_HELP_ITEM = "ais-assign";
export const BANK_AIS_ASSIGN_HELP_HREF = `/help?item=${BANK_AIS_ASSIGN_HELP_ITEM}`;
export const BANK_AIS_DISCONNECT_HELP_ITEM = "ais-disconnect";
export const BANK_AIS_DISCONNECT_HELP_HREF = `/help?item=${BANK_AIS_DISCONNECT_HELP_ITEM}`;
export const BANK_AIS_TROUBLESHOOT_HELP_ITEM = "ais-troubleshoot";
export const BANK_AIS_TROUBLESHOOT_HELP_HREF = `/help?item=${BANK_AIS_TROUBLESHOOT_HELP_ITEM}`;
export const BANK_AIS_FETCH_HELP_ITEM = "ais-fetch";
export const BANK_AIS_FETCH_HELP_HREF = `/help?item=${BANK_AIS_FETCH_HELP_ITEM}`;
export const BANK_AIS_ADD_MORE_HELP_ITEM = "ais-add-more";
export const BANK_AIS_ADD_MORE_HELP_HREF = `/help?item=${BANK_AIS_ADD_MORE_HELP_ITEM}`;
export const BANK_AIS_CATEGORIES_HELP_ITEM = "ais-categories";
export const BANK_AIS_CATEGORIES_HELP_HREF = `/help?item=${BANK_AIS_CATEGORIES_HELP_ITEM}`;

export const CAPTAIN_OPEN_BANK_AIS_CONNECT_EVENT = "captain:bank-ais-connect";
export const CAPTAIN_OPEN_BANK_AIS_MAP_EVENT = "captain:bank-ais-map";
export const CAPTAIN_OPEN_BANK_AIS_PROGRESS_EVENT = "captain:bank-ais-progress";
export const CAPTAIN_OPEN_BANK_AIS_RULES_SUGGEST_EVENT =
  "captain:bank-ais-rules-suggest";
export const BANK_AIS_PICKER_RENDER_CAP = 80;

export type BankAisConnectDetail = {
  accountId?: string;
  returnTo?: BankAisReturnTo;
  scope?: BankAisConnectScope;
};

const BANK_AIS_SCOPE_QUEUE_PREFIX = "westara.bank-ais.scope-queue.";
const BANK_AIS_ALSO_DEPOT_PREFIX = "westara.bank-ais.also-depot.";
const BANK_AIS_SCOPE_ORIGIN_PREFIX = "westara.bank-ais.scope-origin.";

/** Drop a leftover second-form queue. One Web Form already covered every ticked type. */
export function clearStoredBankAisScopeQueue(connectionId: string): void {
  if (typeof window === "undefined") return;
  const id = connectionId.trim();
  if (!id) return;
  try {
    window.sessionStorage.removeItem(`${BANK_AIS_SCOPE_QUEUE_PREFIX}${id}`);
    window.sessionStorage.removeItem(`${BANK_AIS_ALSO_DEPOT_PREFIX}${id}`);
    window.sessionStorage.removeItem(`${BANK_AIS_SCOPE_ORIGIN_PREFIX}${id}`);
  } catch {
    // private mode
  }
}

export function isBankAisReturnTo(
  raw: string | null | undefined,
): raw is BankAisReturnTo {
  return (
    raw === "accounts" ||
    raw === "actuals" ||
    raw === "integrations" ||
    raw === "setup"
  );
}

export function parseBankAisReturnTo(
  raw: string | null | undefined,
): BankAisReturnTo {
  return isBankAisReturnTo(raw) ? raw : "integrations";
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isBankAisConnectionId(
  raw: string | null | undefined,
): raw is string {
  return typeof raw === "string" && UUID_RE.test(raw);
}

/** Captain callback `ref` — connection id + return surface. */
export function buildBankAisRequisitionRef(input: {
  connectionId: string;
  returnTo: BankAisReturnTo;
}): string {
  return `captain.${input.connectionId}.${input.returnTo}`;
}

export function withBankAisCallbackRef(
  redirectUrl: string,
  input: { connectionId: string; returnTo: BankAisReturnTo },
): string {
  const url = new URL(redirectUrl);
  url.searchParams.set("ref", buildBankAisRequisitionRef(input));
  return url.toString();
}

export function parseBankAisRequisitionRef(raw: string | null | undefined): {
  connectionId: string | null;
  returnTo: BankAisReturnTo;
} {
  const parts = (raw ?? "").trim().split(".");
  if (
    parts[0] === "captain" &&
    isBankAisConnectionId(parts[1]) &&
    parts.length >= 3
  ) {
    return {
      connectionId: parts[1],
      returnTo: parseBankAisReturnTo(parts[2]),
    };
  }
  return { connectionId: null, returnTo: "integrations" };
}

export function isBankAisReturnOutcome(
  raw: string | null | undefined,
): raw is BankAisReturnOutcome {
  return (
    raw === "linked" ||
    raw === "ok" ||
    raw === "pending" ||
    raw === "error" ||
    raw === "signin"
  );
}

export type BankAisReturnQuery = {
  outcome: BankAisReturnOutcome;
  connectionId: string | null;
  accounts: number;
  synced: number;
};

/** Umami `bank-connect`: only a consent that came back ok or linked counts. */
export function bankAisReturnIsConnected(
  outcome: BankAisReturnOutcome | null | undefined,
): boolean {
  return outcome === "ok" || outcome === "linked";
}

export function parseBankAisReturnQuery(
  params: Pick<URLSearchParams, "get">,
): BankAisReturnQuery | null {
  const outcomeRaw = params.get("bankais");
  if (!isBankAisReturnOutcome(outcomeRaw)) return null;
  const accounts = Number.parseInt(params.get("accounts") ?? "0", 10);
  const synced = Number.parseInt(params.get("synced") ?? "0", 10);
  const connectionId = params.get("connection")?.trim() || null;
  return {
    outcome: outcomeRaw,
    connectionId,
    accounts: Number.isFinite(accounts) && accounts > 0 ? accounts : 0,
    synced: Number.isFinite(synced) && synced > 0 ? synced : 0,
  };
}

export function bankAisLandingPath(
  returnTo: BankAisReturnTo,
  flags: {
    bankais: BankAisReturnOutcome;
    connectionId?: string | null;
    accounts?: number;
    synced?: number;
  },
): string {
  const path =
    returnTo === "actuals"
      ? "/budget/spend"
      : returnTo === "setup"
        ? "/bridge"
        : returnTo === "accounts"
          ? "/accounts"
          : "/settings/integrations";
  const params = new URLSearchParams();
  if (returnTo === "setup") params.set("setup", "1");
  params.set("bankais", flags.bankais);
  if (flags.connectionId) params.set("connection", flags.connectionId);
  if (flags.accounts && flags.accounts > 0) {
    params.set("accounts", String(flags.accounts));
  }
  if (flags.synced && flags.synced > 0) {
    params.set("synced", String(flags.synced));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

export function bankAisConnectHref(
  returnTo: BankAisReturnTo = "accounts",
): string {
  if (returnTo === "actuals") return "/budget/spend?connect=bank";
  if (returnTo === "setup") return "/bridge?setup=1&connect=bank";
  if (returnTo === "integrations") {
    return "/settings/integrations?connect=bank";
  }
  return "/accounts?connect=bank";
}

/** Zuweisen / fetch sheet on the origin route — never a forced Actuals visit. */
export function bankAisMapHref(returnTo: BankAisReturnTo = "accounts"): string {
  if (returnTo === "actuals") return "/budget/spend?connect=map";
  if (returnTo === "setup") return "/bridge?setup=1&connect=map";
  if (returnTo === "integrations") {
    return "/settings/integrations?connect=map";
  }
  return "/accounts?connect=map";
}

/**
 * Connection to open in the global Zuweisen / fetch sheet.
 * Prefer never-mapped remotes, then any first-run work row.
 */
export function bankAisHostWorkConnectionId(
  connections: readonly BankAisConnectionRow[],
): string | null {
  return (
    bankAisFirstAutoOpenMapRemoteId(connections) ??
    pickBankAisFirstRunConnection(connections)?.id ??
    null
  );
}

/**
 * Map-sheet lookup after /api/bank-ais/status.
 * Fetch failure is not “no connection” — callers must not open the picker.
 */
export type BankAisHostMapResolve =
  | { ok: true; connectionId: string | null }
  | { ok: false };

export function bankAisHostMapResolveFromFetch(input: {
  ok: boolean;
  connections?: readonly BankAisConnectionRow[] | null;
}): BankAisHostMapResolve {
  if (!input.ok) return { ok: false };
  return {
    ok: true,
    connectionId: bankAisHostWorkConnectionId(input.connections ?? []),
  };
}

/** Giro/savings/card → cash. Depot → portfolio. Loan/membership → other. Never BTC. */
export function accountCanHostBankAis(
  accountType: string | null | undefined,
  kind?: BankAisRemoteKind | null,
): boolean {
  return bankAisAccountCanHostRemoteKind(accountType, kind);
}

export { accountCanAppearInBankAisMap, accountsForBankAisRemotePicker };

export type BankAisPrimaryConnectChoice = {
  wantCash: boolean;
  wantDepot: boolean;
};

/**
 * Giro and Wertpapiere can both be on. The leftover cluster is queued
 * (one Web Form each). Do not drop the last remaining type.
 */
export function bankAisTogglePrimaryConnectChoice(
  current: BankAisPrimaryConnectChoice,
  which: "cash" | "depot",
  extrasOn: boolean,
): BankAisPrimaryConnectChoice {
  const next: BankAisPrimaryConnectChoice =
    which === "cash"
      ? { wantCash: !current.wantCash, wantDepot: current.wantDepot }
      : { wantCash: current.wantCash, wantDepot: !current.wantDepot };
  if (!next.wantCash && !next.wantDepot && !extrasOn) return current;
  return next;
}

export function bankAisActualsHref(): string {
  return "/budget/spend?month=all";
}

/** Checkout source for the picker rescue when Open Banking is plan-locked. */
export function bankAisConnectRescueSource(
  returnTo: BankAisReturnTo,
): "setup_open_banking" | "integrations_open_banking" {
  return returnTo === "integrations"
    ? "integrations_open_banking"
    : "setup_open_banking";
}

function bankAisLiveWorkRows(
  connections: readonly BankAisConnectionRow[],
): BankAisConnectionRow[] {
  return connections.filter((row) => row.status !== "revoked");
}

/** Prefer the login that still needs work (assign → first sync → pending). */
export function pickBankAisFirstRunConnection(
  connections: readonly BankAisConnectionRow[],
): BankAisConnectionRow | null {
  const live = bankAisLiveWorkRows(connections);
  const needsMap = live.find((row) => bankAisNeedsAccountMap(row));
  if (needsMap) return needsMap;
  const unsynced = live.find(
    (row) =>
      bankAisIsMapped(row) &&
      bankAisRemoteFeedsActuals(row.remoteKind) &&
      !row.lastSyncedAt,
  );
  if (unsynced) return unsynced;
  const pending = live.find((row) => row.status === "pending");
  if (pending) return pending;
  const linked = live.find((row) => row.status === "linked");
  if (linked) return linked;
  return live[0] ?? null;
}

export function dispatchBankAisRulesSuggest(transactionIds: string[]): void {
  if (typeof window === "undefined") return;
  const ids = transactionIds.map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) return;
  window.dispatchEvent(
    new CustomEvent(CAPTAIN_OPEN_BANK_AIS_RULES_SUGGEST_EVENT, {
      detail: { transactionIds: ids.slice(0, 2000) },
    }),
  );
}

export function bankAisRulesSuggestIdsFromEvent(event: Event): string[] {
  if (!(event instanceof CustomEvent)) return [];
  const raw = (event.detail as { transactionIds?: unknown } | undefined)
    ?.transactionIds;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (id): id is string => typeof id === "string" && id.trim().length > 0,
    )
    .map((id) => id.trim())
    .slice(0, 2000);
}

export type BankAisMapDetail = {
  connectionId?: string;
  preferredAccountId?: string;
  returnTo?: BankAisReturnTo;
};

export function bankAisMapDetailFromEvent(event: Event): BankAisMapDetail {
  if (!(event instanceof CustomEvent)) return {};
  const raw = event.detail as BankAisMapDetail | undefined;
  const connectionId = raw?.connectionId?.trim();
  const preferredAccountId = raw?.preferredAccountId?.trim();
  return {
    ...(connectionId ? { connectionId } : {}),
    ...(preferredAccountId ? { preferredAccountId } : {}),
    ...(raw?.returnTo ? { returnTo: raw.returnTo } : {}),
  };
}

export function dispatchBankAisMap(input: BankAisMapDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(CAPTAIN_OPEN_BANK_AIS_MAP_EVENT, { detail: input }),
  );
}

/** Reopen the bank return sheet onto connect / per-account fetch progress. */
export function dispatchBankAisProgress(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CAPTAIN_OPEN_BANK_AIS_PROGRESS_EVENT));
}

export function dispatchBankAisConnect(
  detail: BankAisConnectDetail = {},
): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<BankAisConnectDetail>(CAPTAIN_OPEN_BANK_AIS_CONNECT_EVENT, {
      detail,
    }),
  );
}

export function bankAisConnectDetailFromEvent(
  event: Event,
): BankAisConnectDetail {
  if (!(event instanceof CustomEvent)) return {};
  const detail = event.detail as BankAisConnectDetail | undefined;
  if (!detail || typeof detail !== "object") return {};
  return {
    accountId:
      typeof detail.accountId === "string" && detail.accountId.trim()
        ? detail.accountId
        : undefined,
    returnTo: isBankAisReturnTo(detail.returnTo) ? detail.returnTo : undefined,
    scope: parseAggregationConnectScope(detail.scope) ?? undefined,
  };
}

export type BankAisCategorizeSource = "grok" | "local";

export type BankAisSyncToastCopy = {
  actuals: (count: number) => string;
  actualsAccount: (count: number, account: string) => string;
  logbook: (count: number) => string;
  logbookAccount: (count: number, account: string) => string;
  mixed: (actuals: number, logbook: number) => string;
  current: string;
  currentAccounts: (accounts: number) => string;
  failedSuffix: (failed: number) => string;
  failedOnly: (failed: number) => string;
  alreadyOn?: (account: string) => string;
};

export type BankAisSyncToastInput = {
  createdActuals?: number;
  createdLogbook?: number;
  /** @deprecated Prefer createdActuals + createdLogbook. Treated as Actuals. */
  created?: number;
  accounts: number;
  failed: number;
  alreadyOnAccountName?: string | null;
  /** Set only when every new row landed on one Westara host. */
  hostAccountName?: string | null;
};

function bankAisSyncToastCreated(input: BankAisSyncToastInput): {
  actuals: number;
  logbook: number;
} {
  const logbook = Math.max(0, Math.trunc(input.createdLogbook ?? 0));
  const actualsExplicit = input.createdActuals;
  if (actualsExplicit != null) {
    return { actuals: Math.max(0, Math.trunc(actualsExplicit)), logbook };
  }
  const total = Math.max(0, Math.trunc(input.created ?? 0));
  return { actuals: Math.max(0, total - logbook), logbook };
}

function bankAisSyncToastDestinationLine(
  actuals: number,
  logbook: number,
  host: string | null,
  copy: BankAisSyncToastCopy,
): string | null {
  if (actuals > 0 && logbook > 0) return copy.mixed(actuals, logbook);
  if (logbook > 0) {
    return host ? copy.logbookAccount(logbook, host) : copy.logbook(logbook);
  }
  if (actuals > 0) {
    return host ? copy.actualsAccount(actuals, host) : copy.actuals(actuals);
  }
  return null;
}

/** One-line Sync title — Istwerte vs Logbook, optional host, fail count. */
export function buildBankAisSyncToastTitle(
  input: BankAisSyncToastInput,
  copy: BankAisSyncToastCopy,
): string {
  const { actuals, logbook } = bankAisSyncToastCreated(input);
  const host = input.hostAccountName?.trim() || null;
  const alreadyOn = input.alreadyOnAccountName?.trim();
  const destination = bankAisSyncToastDestinationLine(
    actuals,
    logbook,
    host,
    copy,
  );
  if (destination) {
    return input.failed > 0
      ? `${destination}${copy.failedSuffix(input.failed)}`
      : destination;
  }
  if (input.failed > 0) return copy.failedOnly(input.failed);
  if (alreadyOn && copy.alreadyOn) return copy.alreadyOn(alreadyOn);
  if (input.accounts > 1) return copy.currentAccounts(input.accounts);
  return copy.current;
}

/** Quiet Sync toast description — only when the statement check needs a look. */
export function bankAisSyncToastDescription(input: {
  created: number;
  categorizeSource?: BankAisCategorizeSource | null;
  integrityStatus?: string | null;
  grokLine: string;
  integrityBalanced: string;
  integrityGap: string;
}): string | undefined {
  if (input.integrityStatus === "gap") return input.integrityGap;
  return undefined;
}

/** Holen of this login locks its sheet. A fetch of another login does not. */
export function bankAisHolenLocksVendorGroup(
  lineIds: readonly string[],
  connectionIds: readonly string[],
): boolean {
  if (lineIds.length === 0 || connectionIds.length === 0) return false;
  const ids = new Set(connectionIds);
  return lineIds.some((id) => ids.has(id.trim()));
}

/** Renew cannot set consentRefresh. The route returns 400. */
export function bankAisConsentRefreshMissingScopes(input: {
  consentRefresh?: boolean | null;
  scope?: string | null;
  scopes?: readonly unknown[] | null;
}): boolean {
  if (input.consentRefresh !== true) return false;
  if (input.scope) return false;
  return !input.scopes || input.scopes.length === 0;
}

/** Types a silent add actually linked, versus types still marked not included. */
export function bankAisAddedScopeSplit(input: {
  requested: readonly BankAisConnectScope[];
  absentScopes?: readonly BankAisConnectScope[] | null;
  unavailable?: boolean;
}): {
  connected: BankAisConnectScope[];
  absent: BankAisConnectScope[];
} {
  const absent = new Set(input.absentScopes ?? []);
  const connected: BankAisConnectScope[] = [];
  const missing: BankAisConnectScope[] = [];
  for (const scope of input.requested) {
    if (input.unavailable === true || absent.has(scope)) missing.push(scope);
    else connected.push(scope);
  }
  return { connected, absent: missing };
}

export function isBankAisConsentCannotAdd(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  return (
    "consentCannotAdd" in value &&
    (value as { consentCannotAdd?: boolean }).consentCannotAdd === true
  );
}

/** Incomplete SECURITY tape — never a green full-sync, even with Istwerte. */
export function bankAisHolenUsesPositionsToast(input: {
  depotTape?: BankAisDepotTapeNoteKind | null;
  createdActuals?: number;
}): boolean {
  return bankAisDepotTapeIsIncompleteHistory(input.depotTape);
}
