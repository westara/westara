/**
 * Client-safe Open Banking AIS types (provider-neutral; live path is account-aggregation).
 * Cash remotes land in budget_transactions (Istwerte). Depot remotes land in
 * the Logbook (`transactions`) — never Istwerte.
 */

import {
  ACCOUNT_AGGREGATION_CONNECTS_PAUSED,
  ACCOUNT_AGGREGATION_SYNC_PAUSED,
  AGGREGATION_ACCOUNT_KINDS,
  type AggregationConnectScope,
  type AggregationPhase1ProviderId,
  type AggregationProviderId,
  inferAggregationKindFromProductName,
  isAggregationProviderId,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  BANK_AIS_LAST_ERROR_PART,
  BANK_AIS_SIGN_IN_MARKER,
  bankAisAddPlanIsRunning,
  bankAisIsAddScopePendingMarker,
  bankAisIsDownloadFailedMarker,
  bankAisIsScopeAbsentMarker,
  bankAisLastErrorParts,
  parseBankAisAddForm,
  parseBankAisAddPlan,
} from "@/lib/captain/bank-ais/bank-ais-last-error-shared";
import {
  bankAisIsLegacyMisclassifiedRemote,
  bankAisIsMapSkipMarker,
  bankAisRemoteFeedsLogbook,
} from "@/lib/captain/bank-ais/bank-ais-toolbar-shared";

export {
  BankAisAlreadyLinkedError,
  type BankAisInstitutionConnectMode,
  type BankAisInstitutionConnectPlan,
  type BankAisRelinkMode,
  type BankAisRelinkTarget,
  bankAisAddMoreScopes,
  bankAisAddMoreScopesForAccountType,
  bankAisAddScopeNeedsFreshImport,
  bankAisLinkedScopes,
  bankAisLiveVendorGroupForInstitution,
  bankAisManualHubBankAction,
  bankAisPlanConnectScopes,
  bankAisPlanInstitutionConnect,
  bankAisRelinkHasAction,
  bankAisRelinkOffer,
  bankAisRelinkTargetForManualAccount,
  bankAisRenewScopes,
  bankAisScopeAlreadyLinked,
  bankAisScopesToAdd,
  bankAisSortAddMoreScopesForAccount,
} from "@/lib/captain/bank-ais/bank-ais-connect-plan-shared";
export {
  BANK_AIS_CONTENT_HASH_PREFIX,
  BANK_AIS_IMPORT_HASH_PREFIX,
  BANK_AIS_PROVIDER_ACCOUNT_HASH_PREFIX,
  type BankAisAccountHashScope,
  type BankAisCashImportHashParts,
  type BankAisWipeKeySet,
  type BankAisWipeRemote,
  bankAisAccountHashKey,
  bankAisCashCousinGroupKey,
  bankAisCashHashesAreSameRemote,
  bankAisCashRemoteKey,
  bankAisCompactIban,
  bankAisCurrenciesConflict,
  bankAisFullIbansConflict,
  bankAisIbanLast4,
  bankAisImportedHashIsWipable,
  bankAisImportHashesAreRelated,
  bankAisLegacyImportHash,
  bankAisNormalizeCurrency,
  bankAisNormalizedFullMask,
  bankAisRelatedImportHashes,
  bankAisRemotesShareCashHost,
  bankAisStoredHashSetHasCousin,
  bankAisWipeAccountKeySet,
  bankAisWipeAccountKeys,
  bankAisWipeAccountKeysForHost,
  generateBankAisImportHash,
  isBankAisContentImportHash,
  isBankAisDepotImportHash,
  isBankAisImportHash,
  maskIban,
  parseBankAisCashImportHash,
  selectBankAisWipableRows,
} from "@/lib/captain/bank-ais/bank-ais-import-hash-shared";
export {
  BANK_AIS_ADD_PLAN_PREFIX,
  BANK_AIS_ADD_SCOPE_PENDING_LIKE,
  BANK_AIS_ADD_SCOPE_PENDING_PREFIX,
  BANK_AIS_LAST_ERROR_PART,
  BANK_AIS_SCOPE_ABSENT_PREFIX,
  BANK_AIS_SIGN_IN_MARKER,
  type BankAisRemoveScopesRefusal,
  type BankAisRemoveScopeTarget,
  bankAisAddFormMarker,
  bankAisAddPlanIsRunning,
  bankAisAddPlanMarker,
  bankAisAddScopeAfterUserForm,
  bankAisAddScopeFinishedWithoutForm,
  bankAisAddScopePendingMarker,
  bankAisAddScopeShouldSkipSameLoginUpdate,
  bankAisAddScopeSilentResult,
  bankAisCashHolenLastError,
  bankAisDownloadFailedMarker,
  bankAisIsAddScopePendingMarker,
  bankAisIsDownloadFailedMarker,
  bankAisIsScopeAbsentMarker,
  bankAisIsSignInMarker,
  bankAisLastErrorCanHoldAddScopePending,
  bankAisLastErrorKeepingScopeAbsent,
  bankAisLastErrorParts,
  bankAisLastErrorWithAddForm,
  bankAisLastErrorWithAddPlan,
  bankAisLastErrorWithAddPlanRunning,
  bankAisLastErrorWithoutAddForm,
  bankAisLastErrorWithoutAddPlan,
  bankAisLastErrorWithoutPendingScopes,
  bankAisLastErrorWithPendingAdd,
  bankAisLastErrorWithPendingAdds,
  bankAisLastErrorWithScopeAbsent,
  bankAisLastErrorWithSignIn,
  bankAisRemoveScopeRowRevoked,
  bankAisScopeAbsentMarker,
  bankAisScopesNotOnLogin,
  parseBankAisAddForm,
  parseBankAisAddPlan,
  parseBankAisAddScopePending,
  parseBankAisAddScopesPending,
  parseBankAisScopeAbsent,
  parseBankAisScopesAbsent,
  planBankAisRemoveScopes,
} from "@/lib/captain/bank-ais/bank-ais-last-error-shared";
export {
  type AisDuplicateSiblingLink,
  type AisDuplicateSiblingRow,
  accountCanAppearInBankAisMap,
  accountsForBankAisRemotePicker,
  aisAccountsWithUntrustedIban,
  type BankAisRemoteKind,
  bankAisAccountCanHostRemoteKind,
  bankAisDuplicateLinksByAccount,
  bankAisHostsReservedForOtherRemotes,
  bankAisRemoteKindToCaptainType,
  bankAisVendorGroupKey,
  listAisDuplicateAccountSiblings,
  listAisIbanSiblings,
  matchCaptainAccountForAisRemote,
  matchRevokedAisAccount,
  normalizeAisMergeDropIds,
  pickUniqueAisIbanSibling,
} from "@/lib/captain/bank-ais/bank-ais-match-shared";

export {
  BANK_AIS_MAP_SKIPPED,
  BANK_AIS_SYNC_STALE_MS,
  type BankAisSetupProgress,
  type BankAisStatusFields,
  type BankAisToolbarPhase,
  type BankAisToolbarState,
  bankAisAccountHasLiveRemote,
  bankAisCanRelinkRevoked,
  bankAisCanRemap,
  bankAisFirstAutoOpenMapRemoteId,
  bankAisFirstMapRemoteId,
  bankAisGroupMayRematch,
  bankAisGroupNeedsAccountMap,
  bankAisHasSharedWestaraHost,
  bankAisHolenConnectionIds,
  bankAisIsLegacyMisclassifiedRemote,
  bankAisIsMapped,
  bankAisIsMapSkipMarker,
  bankAisIsSyncStale,
  bankAisLiveGroupRelinkTargetId,
  bankAisNeedsAccountMap,
  bankAisProviderAllowsHolen,
  bankAisRemoteFeedsActuals,
  bankAisRemoteFeedsLogbook,
  bankAisRemoteIsGluedOntoCashHost,
  bankAisRemotesGluedOntoCashHost,
  bankAisSharedWestaraHostRemoteIds,
  bankAisToolbarFetchIds,
  bankAisVendorGroupHasRelinkableRevoked,
  resolveBankAisSetupProgress,
  resolveBankAisToolbarState,
} from "@/lib/captain/bank-ais/bank-ais-toolbar-shared";
export {
  type BankAisVendorGroup,
  type BankAisVendorGroupRow,
  bankAisIsSameVendorGroup,
  bankAisMapSheetConnections,
  bankAisShouldRevokeSibling,
  bankAisVendorGroupAddMoreTargetId,
  bankAisVendorGroupRowsForDisconnect,
  groupBankAisVendorGroups,
  hideSupersededBankAisVendorGroups,
  listBankAisOriginSiblings,
  listBankAisReturnSyncBanks,
  listBankAisVendorGroupIds,
  mergeBankAisConnectionRows,
} from "@/lib/captain/bank-ais/bank-ais-vendor-group-shared";

import type { BankAisRemoteKind } from "@/lib/captain/bank-ais/bank-ais-match-shared";
import { hasBudgetTransactionAccountId } from "@/lib/captain/budget/budget-transaction-account-shared";

import { redactIbanLikeTokens } from "@/lib/observability/pii-redact-shared";

/** Legacy rows only — not a live vendor. */
export const BANK_AIS_PROVIDER_GOCARDLESS = "gocardless" as const;

/**
 * BANKSapi REG/Protect chooses the bank inside its form.
 * This id is only the pending shell until the access returns a provider id.
 */
export const BANKSAPI_DIRECT_INSTITUTION_ID = "banksapi-form";

export function isBanksapiDirectInstitution(
  institutionId: string | null | undefined,
): boolean {
  return institutionId?.trim() === BANKSAPI_DIRECT_INSTITUTION_ID;
}

/** Add and remove of Kontenarten is the finAPI login. BANKSapi chooses products in its form. */
export function bankAisOffersAccountTypeChanges(
  provider: string | null | undefined,
): boolean {
  return provider === "finapi";
}

export type BankAisProvider =
  | AggregationProviderId
  | typeof BANK_AIS_PROVIDER_GOCARDLESS;

export function parseBankAisProvider(
  raw: string | null | undefined,
): BankAisProvider {
  if (isAggregationProviderId(raw)) return raw;
  if (raw === BANK_AIS_PROVIDER_GOCARDLESS) return BANK_AIS_PROVIDER_GOCARDLESS;
  return BANK_AIS_PROVIDER_GOCARDLESS;
}

/** Prefer the permanent vendor connection; fall back to the current session. */
export function bankAisVendorRef(row: {
  vendorConnectionId?: string | null;
  requisitionId: string;
}): string {
  return row.vendorConnectionId?.trim() || row.requisitionId;
}

const AIS_VENDOR_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** finAPI numeric bankConnectionId or BANKSapi bankzugang UUID. */
export function isBankAisVendorConnectionRef(
  raw: string | null | undefined,
): boolean {
  const value = raw?.trim() ?? "";
  if (!value) return false;
  if (/^\d+$/.test(value)) return true;
  return AIS_VENDOR_UUID_RE.test(value);
}

/** GET/POST callback should still run for first-link or in-flight re-auth. */
export function bankAisNeedsCallbackComplete(row: {
  status: BankAisConnectionStatus;
  requisitionId: string;
  vendorConnectionId?: string | null;
}): boolean {
  if (row.status === "revoked") return false;
  if (row.status === "pending") return true;
  const vendor = row.vendorConnectionId?.trim() ?? "";
  if (vendor && vendor !== row.requisitionId.trim()) return true;
  if (!vendor && (row.status === "error" || row.status === "expired")) {
    return true;
  }
  return false;
}

/**
 * Public callback lookup key (web-form id). Reject numeric bankConnectionIds —
 * those collide across tenants and must not complete a stranger's row.
 */
export function isBankAisPublicVendorSessionId(
  raw: string | null | undefined,
): boolean {
  const id = raw?.trim() ?? "";
  return id.length > 0 && !/^\d+$/.test(id);
}

/** Abort/fail must not flip a durable vendor connection to error. */
export function bankAisShouldKeepConsentOnCallbackFailure(row: {
  status: BankAisConnectionStatus;
  vendorConnectionId?: string | null;
}): boolean {
  if (row.status === "revoked") return false;
  return (
    Boolean(row.vendorConnectionId?.trim()) ||
    row.status === "linked" ||
    row.status === "expired"
  );
}

/** Stored when a first-time Web Form never became a vendor login. */
export const BANK_AIS_CONSENT_INCOMPLETE = "Bank consent did not complete";

/**
 * Pending Web Forms older than this with no vendor session are leftovers.
 * In-flight bank websites typically finish in minutes.
 */
export const BANK_AIS_ABANDONED_PENDING_TTL_MS = 2 * 60 * 60 * 1000;

/**
 * First-time Web Form that never received a vendor login or a mapped host.
 * Not a live Holen failure — there is nothing to renew.
 */
export function bankAisIsIncompleteConsentAttempt(row: {
  status: string;
  vendorConnectionId?: string | null;
  accountId?: string | null;
  providerAccountId?: string | null;
}): boolean {
  if (row.status !== "error" && row.status !== "pending") return false;
  if (row.vendorConnectionId?.trim()) return false;
  if (row.accountId?.trim()) return false;
  if (row.providerAccountId?.trim()) return false;
  return true;
}

/**
 * Incomplete consent that should be revoked: failed first-form (error) or a
 * pending row older than the TTL. In-flight pending stays until the captain
 * finishes or the TTL elapses.
 */
export function bankAisIsAbandonedIncompleteConsent(
  row: {
    status: string;
    vendorConnectionId?: string | null;
    accountId?: string | null;
    providerAccountId?: string | null;
    updatedAt?: string | Date | null;
    createdAt?: string | Date | null;
  },
  now: Date = new Date(),
  pendingTtlMs = BANK_AIS_ABANDONED_PENDING_TTL_MS,
): boolean {
  if (!bankAisIsIncompleteConsentAttempt(row)) return false;
  if (row.status === "error") return true;
  const stamp = row.updatedAt ?? row.createdAt ?? null;
  if (!stamp) return false;
  const at = stamp instanceof Date ? stamp : new Date(stamp);
  if (Number.isNaN(at.getTime())) return false;
  return now.getTime() - at.getTime() >= pendingTtlMs;
}

export type BankAisConnectionStatus =
  | "pending"
  | "linked"
  | "expired"
  | "error"
  | "revoked";

const BANK_AIS_REMOTE_KINDS: readonly BankAisRemoteKind[] =
  AGGREGATION_ACCOUNT_KINDS;

export function parseBankAisRemoteKind(
  raw: string | null | undefined,
): BankAisRemoteKind | null {
  const value = raw?.trim().toLowerCase() ?? "";
  return BANK_AIS_REMOTE_KINDS.includes(value as BankAisRemoteKind)
    ? (value as BankAisRemoteKind)
    : null;
}

/** Sparen line follows the remote kind. Giro stays unset so the name guess still runs. */
export function bankAisSavingsFlagForKind(
  kind: BankAisRemoteKind | null | undefined,
): true | undefined {
  if (kind === "savings" || kind === "bausparen") return true;
  return undefined;
}

/** Depot shells are Logbook / Fleet only. Membership is a share snapshot, not Istwerte. */
export function bankAisAccountTypeFeedsActuals(
  accountType: string | null | undefined,
): boolean {
  return (
    accountType === "bank_cash" ||
    accountType === "credit_card" ||
    accountType === "loan" ||
    accountType === "other"
  );
}

export type BankAisSyncDestination = "actuals" | "logbook";

/**
 * Sync landing is the remote product — never the Westara host type.
 * Cash / savings / card / Bausparen / loan / membership / unclassified → Istwerte.
 * Depot → Logbook.
 */
export function bankAisSyncDestinationForRemote(
  kind: BankAisRemoteKind | null | undefined,
): BankAisSyncDestination {
  return bankAisRemoteFeedsLogbook(kind) ? "logbook" : "actuals";
}

/**
 * Cash fetch must not write onto a depot shell (that booked Giro as stock).
 * Depot fetch may persist onto any host — rows go to Logbook, never Istwerte.
 */
export function bankAisHostBlocksActualsSync(
  accountType: string | null | undefined,
  kind?: BankAisRemoteKind | null,
): boolean {
  if (kind === "membership") {
    return accountType !== "membership" && accountType !== "other";
  }
  return !bankAisAccountTypeFeedsActuals(accountType);
}

export const BANK_AIS_HOST_MISMATCH = "BANK_AIS_HOST_MISMATCH";

/** Autopilot / Istwerte only consume cash sync ids — never depot Logbook rows. */
export function bankAisActualsCreatedIds(result: {
  destination?: string | null;
  createdIds?: readonly string[] | null;
}): string[] {
  if (result.destination === "logbook") return [];
  return (result.createdIds ?? []).filter((id) => id.trim().length > 0);
}

export {
  AGGREGATION_EXTRA_CONNECT_SCOPES,
  type AggregationConnectScope as BankAisConnectScope,
  type AggregationExtraConnectScope as BankAisExtraConnectScope,
  aggregationConnectScopeFromAccountType,
  aggregationConnectScopeFromRemoteKind,
  aggregationConnectScopesFromRemoteKinds,
  isAggregationConnectScope,
  isAggregationPrimaryConnectScope,
  parseAggregationConnectScope,
  parseAggregationConnectScopeList,
  refineAggregationAccountKind,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";

export function bankAisHostKindForScope(
  scope: AggregationConnectScope,
): BankAisRemoteKind {
  if (scope === "depot") return "depot";
  if (scope === "card") return "card";
  if (scope === "bausparen") return "bausparen";
  if (scope === "loan") return "loan";
  if (scope === "membership") return "membership";
  return "cash";
}

export function bankAisVendorGroupHasRemoteKind(
  rows: readonly Pick<BankAisConnectionRow, "status" | "remoteKind">[],
  kind: BankAisRemoteKind,
): boolean {
  return rows.some(
    (row) => row.status !== "revoked" && row.remoteKind === kind,
  );
}

/**
 * One-shot: skip that still looks like a cash twin of Kreditkartenkonto.
 * After Zuweisen skip we persist refined kind — do not reopen that skip.
 */
export function bankAisSkippedProductNeedsMap(row: {
  status?: string | null;
  accountId?: string | null;
  lastError?: string | null;
  remoteKind?: BankAisRemoteKind | null;
  remoteDisplayName?: string | null;
}): boolean {
  if (row.status === "revoked") return false;
  if (row.accountId?.trim()) return false;
  if (!bankAisIsMapSkipMarker(row.lastError)) return false;
  if (!bankAisIsLegacyMisclassifiedRemote(row)) return false;
  const inferred = inferAggregationKindFromProductName(row.remoteDisplayName);
  return inferred === "card" || inferred === "loan";
}

/**
 * First-link complete may mint one Captain row when the bank returned a
 * single remote. Membership is skip-by-default — leave it unmapped.
 */
export function bankAisShouldAutoCreateSoleRemote(input: {
  createCaptainAccounts: boolean;
  remoteCount: number;
  existingAccountId?: string | null;
  kind?: BankAisRemoteKind | null;
}): boolean {
  return (
    input.createCaptainAccounts &&
    input.remoteCount === 1 &&
    !input.existingAccountId?.trim() &&
    input.kind !== "membership" &&
    input.kind !== "unknown"
  );
}

/** Checking remotes may reuse a unique IBAN cash row. Unknown must not guess. */
export function bankAisMayIbanAutoMatch(
  kind: BankAisRemoteKind | null | undefined,
): boolean {
  return kind === "cash";
}

export type BankAisConnectionRow = {
  id: string;
  accountId: string | null;
  provider: BankAisProvider;
  institutionId: string;
  institutionName: string | null;
  institutionLogoUrl: string | null;
  requisitionId: string;
  /** Permanent aggregator connection. Null until Web Form completes. */
  vendorConnectionId: string | null;
  providerAccountId: string | null;
  ibanMasked: string | null;
  /** finAPI product kind — giro/savings/card/depot may share an IBAN. */
  remoteKind: BankAisRemoteKind | null;
  /** BanksAPI kategorie. Null for finAPI and for free text that is not a code. */
  remoteProductCode?: string | null;
  /** Bank product name (Girokonto, Tagesgeld). Not the IBAN. */
  remoteDisplayName: string | null;
  /** Legal holder from the bank — own vs Vollmacht. */
  remoteHolderName: string | null;
  status: BankAisConnectionStatus;
  accessExpiresAt: string | null;
  lastSyncedAt: string | null;
  /** ISO time the Web Form left a fresh vendor cache. Null means Holen should pull. */
  vendorCacheReadyAt?: string | null;
  /** Open vendor update task. Not shown in the UI. */
  vendorUpdateTaskId?: string | null;
  lastError: string | null;
  /** ISO time vendor DELETE was still outstanding. Null once the login is gone or still live. */
  disconnectScheduledAt?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Catalog-derived clusters this bank can serve. Null = unknown. */
  supportedScopes?: AggregationConnectScope[] | null;
};

export type BankAisInstitution = {
  id: string;
  name: string;
  bic: string | null;
  blz: string | null;
  city: string | null;
  logo: string | null;
  countries: string[];
  /** Max historical days the bank exposes (string from API). */
  transactionTotalDays: string | null;
  /** AISP that serves this catalog row. Connect starts that adapter. */
  provider?: AggregationProviderId | null;
  /** finAPI company group — variety rows use id `group:{id}`. */
  groupId?: string | null;
};

export type BankAisPlatformStatus = {
  /** Licensed AISP adapter registered (not file import). */
  configured: boolean;
  /**
   * Bank verbinden is offered (adapter registered + Ops new-connects on).
   * Existing links still list when this is false.
   */
  connectsEnabled?: boolean;
  /** AIS adapters currently allowed to start a new connect. */
  connectProviders?: AggregationPhase1ProviderId[];
  /** AIS adapters currently allowed to Holen existing logins. */
  syncProviders?: AggregationPhase1ProviderId[];
  /**
   * User may start new AIS connects (Solo trial / Solo / Family / sovereign).
   * Existing logins still list when this is false.
   */
  entitled: boolean;
  connections: BankAisConnectionRow[];
  /** Sandbox bank is offered only outside production. */
  sandboxAvailable?: boolean;
  /**
   * finAPI Access host is the test host, not https://live.finapi.io.
   * Captain UI shows the test-connection line. Bookings are not copied to live.
   */
  accessSandbox?: boolean;
};

export function isBankAisConnectionStatus(
  raw: string | null | undefined,
): raw is BankAisConnectionStatus {
  return (
    raw === "pending" ||
    raw === "linked" ||
    raw === "expired" ||
    raw === "error" ||
    raw === "revoked"
  );
}

/** True when consent is past access_expires_at (90-day PSD2 window). */
export function isBankAisAccessExpired(
  accessExpiresAt: string | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!accessExpiresAt) return false;
  const exp = new Date(accessExpiresAt);
  if (Number.isNaN(exp.getTime())) return false;
  return exp.getTime() <= now.getTime();
}

/** Soft warning window before expiry (days). */
export const BANK_AIS_REAUTH_WARN_DAYS = 14;

export function bankAisNeedsReauthSoon(
  accessExpiresAt: string | null | undefined,
  now: Date = new Date(),
  warnDays = BANK_AIS_REAUTH_WARN_DAYS,
): boolean {
  if (!accessExpiresAt) return false;
  const exp = new Date(accessExpiresAt);
  if (Number.isNaN(exp.getTime())) return false;
  const ms = exp.getTime() - now.getTime();
  return ms > 0 && ms <= warnDays * 24 * 60 * 60 * 1000;
}

/** Poll decision for vendor updateStatus. Thrown/unknown stays pending. */
export function aisVendorReadyPollDecision(
  view: { status: string; categorizationStatus?: string | null } | null,
): "ready" | "abort" | "pending" {
  if (!view) return "pending";
  if (view.status === "error") return "abort";
  if (view.status === "active") {
    if (view.categorizationStatus === "pending") return "pending";
    return "ready";
  }
  return "pending";
}

/**
 * Depot Holen tape notes (`bankais.depot.tape:positions_only`).
 * Persistable, not a consent failure — never show the raw code.
 */
export const BANK_AIS_DEPOT_TAPE_PREFIX = "bankais.depot.tape:";

export function bankAisIsDepotTapeLastErrorMarker(
  lastError: string | null | undefined,
): boolean {
  return (lastError ?? "")
    .split(BANK_AIS_LAST_ERROR_PART)
    .some((part) => part.trim().startsWith(BANK_AIS_DEPOT_TAPE_PREFIX));
}

/** First import found only accounts that must not be stored. */
export const BANK_AIS_NO_LINKABLE_ACCOUNT =
  "The bank did not include an account that can be linked.";

/**
 * Next/compile/i18n throws stored on lastError — not a bank or consent failure.
 * Hub must not treat these as “Check bank link”.
 */
export function bankAisIsInternalLastError(
  lastError: string | null | undefined,
): boolean {
  const raw = lastError?.trim() ?? "";
  if (!raw || bankAisIsMapSkipMarker(raw)) return false;
  const lower = raw.toLowerCase();
  return (
    lower.includes("unable to make a module from invalid json") ||
    lower.includes("expected `,` or `}`") ||
    lower.includes("cannot find module") ||
    lower.includes("module parse failed") ||
    lower.includes("missing_message") ||
    (lower.includes("json") && /at line \d+ column \d+/.test(lower)) ||
    (lower.includes("json") && lower.includes("unexpected token")) ||
    (lower.includes("json") && lower.includes("syntaxerror"))
  );
}

/** Persist user-facing AIS errors only — skip markers stay; internals drop. */
export function bankAisPersistableLastError(
  lastError: string | null | undefined,
): string | null {
  const trimmed = lastError?.trim() || null;
  if (!trimmed) return null;
  if (bankAisIsMapSkipMarker(trimmed)) return trimmed;
  if (bankAisIsInternalLastError(trimmed)) return null;
  if (
    trimmed === ACCOUNT_AGGREGATION_SYNC_PAUSED ||
    trimmed === ACCOUNT_AGGREGATION_CONNECTS_PAUSED
  ) {
    return null;
  }
  return redactIbanLikeTokens(trimmed).slice(0, 500);
}

export function bankAisDisplayError(
  lastError: string | null | undefined,
): string | null {
  const visible = bankAisLastErrorParts(lastError).filter(
    (part) => part !== BANK_AIS_SIGN_IN_MARKER,
  );
  const trimmed = visible.join(BANK_AIS_LAST_ERROR_PART).trim() || null;
  if (!trimmed || bankAisIsMapSkipMarker(trimmed)) return null;
  if (bankAisIsInternalLastError(trimmed)) return null;
  if (bankAisIsDepotTapeLastErrorMarker(trimmed)) return null;
  if (bankAisIsAddScopePendingMarker(trimmed)) return null;
  if (bankAisIsScopeAbsentMarker(trimmed)) return null;
  if (
    parseBankAisAddPlan(trimmed).length > 0 ||
    bankAisAddPlanIsRunning(trimmed) ||
    parseBankAisAddForm(trimmed)
  ) {
    return null;
  }
  if (bankAisIsDownloadFailedMarker(trimmed)) return null;
  if (
    trimmed.startsWith("VENDOR_REVOKE_RETRY:") ||
    trimmed.startsWith("VENDOR_REVOKE_MANUAL:")
  )
    return null;
  return trimmed;
}

/**
 * Table / header chrome reads accounts.connectionStatus, then the live AIS row.
 * A leftover `error` after an internal sync throw is not a bank-link failure
 * when AIS is still linked and lastError is hidden.
 * A real sync error on a still-linked remote is the same warn mark as the
 * account sheet (Needs attention), even when the stored column is connected.
 * A broker or watch-only book that already owns the row keeps its own mark.
 */
export function bankAisAccountHubConnectionStatus(input: {
  connectionStatus: string;
  aisStatus?: string | null;
  aisLastError?: string | null;
  otherLiveBook?: boolean;
}): string {
  if (input.otherLiveBook) return input.connectionStatus;
  const visibleError = Boolean(bankAisDisplayError(input.aisLastError));
  if (input.aisStatus === "error" || input.aisStatus === "expired") {
    return "error";
  }
  if (input.aisStatus === "linked" && visibleError) return "error";
  if (
    input.connectionStatus === "error" &&
    input.aisStatus === "linked" &&
    !visibleError
  ) {
    return "connected";
  }
  return input.connectionStatus;
}

/**
 * Booked AIS rows cannot persist without a Captain account.
 * Empty booked windows may still succeed (pending-only or quiet days).
 */
export function aisBookedSyncNeedsCaptainAccount(
  bookedCount: number,
  accountId: string | null | undefined,
): boolean {
  return bookedCount > 0 && !hasBudgetTransactionAccountId(accountId);
}
