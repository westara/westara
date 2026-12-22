/**
 * Provider-neutral account aggregation (PSD2 AIS + later depot APIs).
 * Pure capability contract — no React, DB, or vendor SDKs.
 *
 * Layers: UI → Transport → Domain → this Capability → Vendors.
 * SaaS auto-sync sits under a licensed AISP. Sovereign stays CSV-first.
 */

export const AGGREGATION_PROVIDER_IDS = [
  "finapi",
  "banksapi",
  "tink",
  "powens",
  "comdirect",
] as const;

export type AggregationProviderId = (typeof AGGREGATION_PROVIDER_IDS)[number];

export function isAggregationProviderId(
  value: string | null | undefined,
): value is AggregationProviderId {
  return (
    typeof value === "string" &&
    (AGGREGATION_PROVIDER_IDS as readonly string[]).includes(value)
  );
}

/** Phase 1 cash aggregators. Depot/direct APIs are Phase 2. */
export const AGGREGATION_PHASE1_PROVIDERS = ["finapi", "banksapi"] as const;

export type AggregationPhase1ProviderId =
  (typeof AGGREGATION_PHASE1_PROVIDERS)[number];

export function isAggregationPhase1Provider(
  value: string | null | undefined,
): value is AggregationPhase1ProviderId {
  return (
    typeof value === "string" &&
    (AGGREGATION_PHASE1_PROVIDERS as readonly string[]).includes(value)
  );
}

export type AggregationConnectionStatus =
  | "pending"
  | "active"
  | "needs_reauth"
  | "error"
  | "revoked";

export const AGGREGATION_ACCOUNT_KINDS = [
  "cash",
  "savings",
  "bausparen",
  "card",
  "depot",
  "loan",
  "membership",
  "unknown",
] as const;

export type AggregationAccountKind = (typeof AGGREGATION_ACCOUNT_KINDS)[number];

/**
 * What the captain asks the aggregator to fetch on this Web Form.
 * Each scope is one bank-interface cluster — never send more than one at once.
 */
export const AGGREGATION_CONNECT_SCOPES = [
  "cash",
  "depot",
  "card",
  "bausparen",
  "loan",
  "membership",
] as const;

export type AggregationConnectScope =
  (typeof AGGREGATION_CONNECT_SCOPES)[number];

/** First-connect primaries. */
export const AGGREGATION_PRIMARY_CONNECT_SCOPES = ["cash", "depot"] as const;

/** Leftover clusters after a login — Giro included so depot-first can add cash. */
export const AGGREGATION_EXTRA_CONNECT_SCOPES = [
  "cash",
  "depot",
  "card",
  "bausparen",
  "loan",
  "membership",
] as const;

export type AggregationExtraConnectScope =
  (typeof AGGREGATION_EXTRA_CONNECT_SCOPES)[number];

export function isAggregationConnectScope(
  value: string | null | undefined,
): value is AggregationConnectScope {
  return (
    typeof value === "string" &&
    (AGGREGATION_CONNECT_SCOPES as readonly string[]).includes(value)
  );
}

export function isAggregationPrimaryConnectScope(
  value: string | null | undefined,
): value is (typeof AGGREGATION_PRIMARY_CONNECT_SCOPES)[number] {
  return (
    typeof value === "string" &&
    (AGGREGATION_PRIMARY_CONNECT_SCOPES as readonly string[]).includes(value)
  );
}

export function parseAggregationConnectScope(
  value: string | null | undefined,
): AggregationConnectScope | null {
  const trimmed = value?.trim().toLowerCase() ?? "";
  return isAggregationConnectScope(trimmed) ? trimmed : null;
}

const DEEP_BANK_INTERFACE_NAMES = new Set([
  "FINTS_SERVER",
  "FINTS",
  "WEB_SCRAPER",
  "WEB_SCRAPING",
]);

const PAYMENT_BANK_INTERFACE_NAMES = new Set(["XS2A", "XS2A_API"]);

/**
 * Live login interfaces. `true` = payment/XS2A only (card/depot add-more on
 * this login is likely to 500). `false` = FinTS/scraper present. `null` = unknown.
 */
export function aggregationLoginIsPaymentInterfaceOnly(
  names: readonly string[] | null | undefined,
): boolean | null {
  if (!names || names.length === 0) return null;
  const upper = names
    .map((name) => name.trim().toUpperCase())
    .filter((name) => name.length > 0);
  if (upper.length === 0) return null;
  if (upper.some((name) => DEEP_BANK_INTERFACE_NAMES.has(name))) return false;
  if (upper.every((name) => PAYMENT_BANK_INTERFACE_NAMES.has(name))) {
    return true;
  }
  return null;
}

/** Card / depot / loan / … typically need FinTS or scraper, not XS2A Giro. */
export function aggregationScopeNeedsDeepBankInterface(
  scope: AggregationConnectScope,
): boolean {
  return scope !== "cash";
}

export function parseAggregationConnectScopeList(
  values: readonly unknown[] | null | undefined,
): AggregationConnectScope[] {
  if (!values) return [];
  const out: AggregationConnectScope[] = [];
  const seen = new Set<AggregationConnectScope>();
  for (const value of values) {
    if (typeof value !== "string") continue;
    const scope = parseAggregationConnectScope(value);
    if (!scope || seen.has(scope)) continue;
    seen.add(scope);
    out.push(scope);
  }
  return out;
}

/** Infer cluster from the bank product name when accountType is generic. */
export function inferAggregationKindFromProductName(
  name: string | null | undefined,
): AggregationAccountKind | null {
  const n = name?.trim().toLowerCase() ?? "";
  if (!n) return null;
  // Debit and prepaid post on Bargeld. Check them before Kreditkarte.
  if (
    /\b(debitkarte|debit|girocard|girokarte|maestro|prepaid|guthabenkarte)\b/.test(
      n,
    ) ||
    /\bec-karte\b/.test(n) ||
    /\bec karte\b/.test(n)
  ) {
    return "cash";
  }
  if (/kreditkarte|credit\s*card/.test(n)) return "card";
  if (
    /\b(visa|mastercard|amex|american express)\b/.test(n) &&
    /\b(card|karte|kartenkonto)\b/.test(n) &&
    !/\b(debit|giro|girokonto|checking)\b/.test(n)
  ) {
    return "card";
  }
  if (/bauspar/.test(n)) return "bausparen";
  if (
    /geschäftsanteil|genossenschaftsanteil|mitgliedschaft|membership/.test(n)
  ) {
    return "membership";
  }
  if (
    /wertpapier|securit|effekten/.test(n) ||
    /direkt\s*depot|direktdepot|wp[\s-]?depot/.test(n) ||
    /(^|[\s\-_./])depot($|[\s\-_./])/.test(n)
  ) {
    return "depot";
  }
  if (/darlehen|\bloan\b|ratenkredit/.test(n)) return "loan";
  if (/kredit(?!karte)/.test(n) && !/dispo|rahmen|linie|limit/.test(n)) {
    return "loan";
  }
  if (/termineinlage|tagesgeld|sparkonto|\bsavings\b/.test(n)) return "savings";
  if (/girokonto|gehälterkonto|gehaltskonto|kontokorrent/.test(n)) {
    return "cash";
  }
  return null;
}

/**
 * Official CREDIT_CARD / SECURITY wins. CHECKING + "Kreditkartenkonto"
 * is still a card for add-more and mapping.
 */
export function refineAggregationAccountKind(
  official: AggregationAccountKind | null | undefined,
  displayName: string | null | undefined,
): AggregationAccountKind {
  const inferred = inferAggregationKindFromProductName(displayName);
  const overridable =
    official == null ||
    official === "cash" ||
    official === "savings" ||
    official === "unknown";
  if (inferred && overridable) return inferred;
  if (official === "unknown") return "unknown";
  // A product the provider did not name and the name does not identify stays
  // unknown. "cash" would file it as a checking account, which is the
  // classification the captain cannot undo later. Unknown is skipped in the
  // Zuweisen list until the captain picks a type.
  if (official == null) return "unknown";
  return official;
}

/** Remote kinds a completed Web Form for this scope typically returns. */
export function aggregationRemoteKindsForScope(
  scope: AggregationConnectScope,
): readonly AggregationAccountKind[] {
  if (scope === "depot") return ["depot"];
  if (scope === "card") return ["card"];
  if (scope === "bausparen") return ["bausparen"];
  if (scope === "loan") return ["loan"];
  if (scope === "membership") return ["membership"];
  return ["cash", "savings"];
}

/** Depot, loan, and membership shells start that Web Form. Everything else starts Giro/savings. */
export function aggregationConnectScopeFromAccountType(
  accountType: string | null | undefined,
): AggregationConnectScope {
  if (accountType === "bank_portfolio") return "depot";
  if (accountType === "loan") return "loan";
  if (accountType === "membership") return "membership";
  return "cash";
}

/**
 * Map a stored remote kind back to the Web Form cluster that produced it.
 * `unknown` is not a cluster — it must not mark Giro as already linked.
 */
export function aggregationConnectScopeFromRemoteKind(
  kind: AggregationAccountKind | null | undefined,
): AggregationConnectScope | null {
  if (kind == null) return "cash";
  if (kind === "unknown") return null;
  if (kind === "depot") return "depot";
  if (kind === "card") return "card";
  if (kind === "bausparen") return "bausparen";
  if (kind === "loan") return "loan";
  if (kind === "membership") return "membership";
  return "cash";
}

export function aggregationConnectScopesFromRemoteKinds(
  kinds: readonly (AggregationAccountKind | null | undefined)[],
): AggregationConnectScope[] {
  const seen = new Set<AggregationConnectScope>();
  const out: AggregationConnectScope[] = [];
  for (const kind of kinds) {
    if (kind == null) continue;
    const scope = aggregationConnectScopeFromRemoteKind(kind);
    if (!scope || seen.has(scope)) continue;
    seen.add(scope);
    out.push(scope);
  }
  return out;
}

export type AggregationTransactionSource =
  | "open_banking"
  | "csv"
  | "manual"
  | "direct_api";

export type AggregationDeploymentSurface = "saas" | "sovereign";

export type CreateConnectionSessionInput = {
  householdId: string;
  userId: string;
  institutionId: string;
  redirectUri: string;
  locale?: "en" | "de";
  /** Existing Westara cash/depot account to map after consent. */
  accountId?: string | null;
  returnTo?: string | null;
  /** Cash = Giro/savings. Depot = securities. Default cash. */
  connectScope?: AggregationConnectScope;
  /** Renew: union of already-linked clusters. Ignored when connectScope is set. */
  connectScopes?: readonly AggregationConnectScope[];
  /**
   * Second sign-in after CONDITIONAL could not see new account types.
   * Sends importNewAccountsMode FORCED. Never set on renew.
   */
  consentRefresh?: boolean;
  /** End-user IP for PSD2 interactive vendor calls. */
  customerIp?: string | null;
  /** Browser User-Agent for PSD2 PSU-Device-OS / PSU-User-Agent. */
  userAgent?: string | null;
  /**
   * Extra clusters (card / depot / …) on a second import: let the Web Form
   * pick FinTS / scraper, not only the payment (XS2A) cash login.
   */
  preferDeepBankInterfaces?: boolean;
};

export type UpdateConnectionSessionInput = CreateConnectionSessionInput & {
  vendorConnectionId: string;
};

export type ConnectionSession = {
  provider: AggregationProviderId;
  sessionId: string;
  authorizeUrl: string;
  /**
   * `form` — open authorizeUrl now.
   * `finished` — task ended with no form.
   * `pending` — still open after the wait. Not a failure.
   */
  updateOutcome?: "form" | "finished" | "pending";
};

export type HandleCallbackInput = {
  provider: AggregationProviderId;
  state: string;
  code?: string | null;
  error?: string | null;
};

export type ConnectionResult = {
  connectionId: string;
  status: AggregationConnectionStatus;
  remoteAccountCount: number;
  /** Bank the vendor form actually opened. Stamped onto the pending shell. */
  remoteInstitutionId?: string | null;
};

export type RemoteInstitution = {
  id: string;
  name: string;
  bic: string | null;
  /** National bank code (BLZ / sort code). Used in search. */
  blz: string | null;
  city: string | null;
  logo: string | null;
  countries: string[];
  transactionTotalDays: string | null;
  /** AISP that listed this row — domain stamps; vendors may omit. */
  provider?: AggregationProviderId | null;
  /** finAPI bank group — set on variety rows (`group:{id}`). */
  groupId?: string | null;
  /**
   * Clusters this institution can serve. `null` = catalog did not say.
   * XS2A-only banks are typically cash; FinTS/scraper can add extras.
   */
  supportedScopes?: AggregationConnectScope[] | null;
};

export type RemoteAccountDownloadStatus =
  | "updated"
  | "download_failed"
  | "updated_fixed"
  | "deprecated";

export type RemoteAccount = {
  externalId: string;
  kind: AggregationAccountKind;
  currency: string;
  displayName: string | null;
  ibanMasked: string | null;
  /** Legal holder when the list payload includes it. */
  accountHolderName?: string | null;
  /** finAPI account status after the connection is READY. */
  downloadStatus?: RemoteAccountDownloadStatus | null;
  /** BanksAPI `kategorie`, uppercase. Absent for finAPI. */
  productCode?: string | null;
};

/** Domain-only identity — never send `ibanFull` to the UI. */
export type RemoteAccountDetails = RemoteAccount & {
  ibanFull: string | null;
  /** Legal holder from the bank (finAPI accountHolderName). */
  accountHolderName?: string | null;
  /** Vendor enum before product-name refine — heal still needs last-4 glue. */
  officialKind?: AggregationAccountKind | null;
};

export type RemoteBalance = {
  externalId: string;
  amount: string;
  currency: string;
  asOf: string | null;
};

export type AggregationActor = {
  userId: string;
  /** End-user IP for PSD2 interactive vendor calls (BANKSapi Customer-IP-Address). */
  customerIp?: string | null;
  /** Browser User-Agent. With customerIp, a captain Holen is user-present. */
  userAgent?: string | null;
};

/** Resume an open vendor update instead of posting a second one. */
export type AggregationRemoteRefreshOptions = {
  updateTaskId?: string | null;
  onUpdateTask?: (taskId: string | null) => Promise<void>;
};

export type FetchTransactionsInput = {
  connectionId: string;
  accountRef: string;
  since?: string | null;
  actor: AggregationActor;
};

/**
 * Silent bank pull before Holen. `sca` = bank wants a Web Form — Holen
 * still reads the last snapshot; Renew is the captain path.
 */
export type AggregationRemoteRefresh = "updated" | "sca" | "unchanged";

export type RemoteTransaction = {
  externalId: string;
  bookedOn: string;
  amount: string;
  currency: string;
  /** Resolved stored payee (counterpart + purpose). */
  description: string;
  /** Who — Berlin Group creditor/debtor, finAPI counterpartName. */
  counterpartName?: string | null;
  /** Why — remittance / purpose. */
  purpose?: string | null;
  /** Bank booking label (finAPI type / additionalInformation). Fallback only. */
  bookingType?: string | null;
  /** Vendor id was not unique inside one pull. Do not auto-pair. */
  identityAmbiguous?: boolean;
};

export type RemoteHolding = {
  externalId: string;
  symbol: string | null;
  isin: string | null;
  wkn: string | null;
  name: string | null;
  quantity: string;
  price: string | null;
  marketValue: string | null;
  currency: string | null;
  asOf: string | null;
};

export type RemoteSecuritiesTxnType =
  | "buy"
  | "sell"
  | "dividend"
  | "transfer_in"
  | "transfer_out"
  | "fee";

export type RemoteSecuritiesTransaction = {
  externalId: string;
  bookedOn: string;
  transactionType: RemoteSecuritiesTxnType;
  quantity: string;
  amount: string;
  price: string | null;
  currency: string;
  isin: string | null;
  wkn: string | null;
  name: string | null;
  description: string | null;
};

export type RemoteSecuritiesTxSource =
  | "securities"
  | "account"
  | "depotumsaetze"
  | "kontoumsaetze";

export type RemoteSecuritiesTransactionsResult = {
  rows: readonly RemoteSecuritiesTransaction[];
  /** Vendor rows present but not mapped (unknown type / missing fields). */
  unmapped: number;
  /** Distinct vendor type labels among unmapped rows — logging / lastError. */
  unmappedTypes?: readonly string[];
  /** Which vendor path produced this list. */
  source?: RemoteSecuritiesTxSource;
  /** Optional GET was 400/404/405 — not a true empty 200. */
  vendorMiss?: boolean;
};

function tapeAnswered(result: RemoteSecuritiesTransactionsResult): boolean {
  return result.vendorMiss !== true;
}

/**
 * Prefer mapped bookings. Official unmapped stays the diagnostic when the
 * fallback has no mapped rows. Empty 200 on either path is not a miss.
 */
export function mergeRemoteSecuritiesTxFetch(
  official: RemoteSecuritiesTransactionsResult,
  fallback: RemoteSecuritiesTransactionsResult,
): RemoteSecuritiesTransactionsResult {
  if (official.rows.length > 0) return official;
  if (fallback.rows.length > 0) return fallback;
  if (official.unmapped > 0) return official;
  if (fallback.unmapped > 0) return fallback;
  if (tapeAnswered(official)) {
    return {
      rows: [],
      unmapped: 0,
      source: official.source,
      vendorMiss: false,
    };
  }
  if (tapeAnswered(fallback)) {
    return {
      rows: [],
      unmapped: 0,
      source: fallback.source,
      vendorMiss: false,
    };
  }
  return {
    rows: [],
    unmapped: 0,
    vendorMiss: true,
    source: fallback.source ?? official.source,
  };
}

export type ConsentStatus = {
  status: AggregationConnectionStatus;
  consentExpiresAt: string | null;
};

export type ConnectionStatusView = ConsentStatus & {
  lastSyncedAt: string | null;
  /** Vendor banking-interface names on this login (`XS2A`, `FINTS_SERVER`, …). */
  bankingInterfaces?: readonly string[] | null;
  /**
   * `ready` — categorization finished or the bank did not send the field.
   * `pending` — still categorizing. Account delete must wait.
   */
  categorizationStatus?: "ready" | "pending" | null;
};

/**
 * Vendor adapter — implemented only in `*-client.ts` under vendors.
 * Domain calls this; UI never imports a vendor.
 */
export type AccountAggregationAdapter = {
  readonly provider: AggregationProviderId;
  listInstitutions(
    country?: string | null,
    query?: string | null,
    groupId?: string | null,
  ): Promise<readonly RemoteInstitution[]>;
  /** One company per row for the empty picker (finAPI bank groups). */
  listInstitutionGroups?(
    country?: string | null,
  ): Promise<readonly RemoteInstitution[]>;
  /** Catalog lookup for an already-linked institution (logo + legal name). */
  getInstitution?(institutionId: string): Promise<RemoteInstitution | null>;
  createConnectionSession(
    input: CreateConnectionSessionInput,
  ): Promise<ConnectionSession>;
  createUpdateSession?(
    input: UpdateConnectionSessionInput,
  ): Promise<ConnectionSession>;
  handleCallback(
    input: HandleCallbackInput & { actor: AggregationActor },
  ): Promise<ConnectionResult>;
  listAccounts(
    sessionOrConnectionRef: string,
    actor: AggregationActor,
  ): Promise<readonly RemoteAccount[]>;
  fetchAccountDetails(
    accountRef: string,
    actor: AggregationActor,
  ): Promise<RemoteAccountDetails | null>;
  fetchBalances(
    accountRef: string,
    actor: AggregationActor,
  ): Promise<readonly RemoteBalance[]>;
  fetchTransactions(
    input: FetchTransactionsInput,
  ): Promise<readonly RemoteTransaction[]>;
  /**
   * Pull new booked days from the bank into the vendor cache.
   * Optional — Holen still GETs the last snapshot when this is missing.
   * Must not throw on SCA / vendor miss; return `sca` / `unchanged`.
   */
  refreshRemoteData?(
    vendorRef: string,
    actor: AggregationActor,
    options?: AggregationRemoteRefreshOptions,
  ): Promise<AggregationRemoteRefresh>;
  /**
   * Optional depot positions. Missing method / 404 → empty.
   * Auth, rate-limit, 400, and 5xx must throw — domain does not swallow them.
   * Implementations must page until pageCount (cap 20).
   */
  fetchHoldings?(
    accountRef: string,
    actor: AggregationActor,
  ): Promise<readonly RemoteHolding[]>;
  /**
   * When true, Holen may persist missing open lots from fetchHoldings.
   * Default off — BANKSapi depotpositionen stay identity-only.
   */
  holdingsFillMissingLots?: boolean;
  /**
   * Optional depot trades. Same miss vs throw contract as fetchHoldings.
   * Do not fall back to cash fetchTransactions — those legs stay in Istwerte.
   */
  fetchSecuritiesTransactions?(
    input: FetchTransactionsInput,
  ): Promise<RemoteSecuritiesTransactionsResult>;
  refreshConsent(
    connectionId: string,
    actor: AggregationActor,
  ): Promise<ConsentStatus>;
  revoke(connectionId: string, actor: AggregationActor): Promise<void>;
  /**
   * Delete one vendor account on an existing login.
   * Must not delete the bank connection. Missing → unsupported.
   */
  deleteRemoteAccount?(
    accountRef: string,
    actor: AggregationActor & { userAgent?: string | null },
  ): Promise<"deleted" | "gone" | "busy" | "failed" | "unsupported">;
  getStatus(
    connectionId: string,
    actor: AggregationActor,
  ): Promise<ConnectionStatusView>;
};

/** Stored on `bank_ais_connections.status` (legacy column). */
export type AggregationStoredConnectionStatus =
  | "pending"
  | "linked"
  | "expired"
  | "error"
  | "revoked";

export function aggregationStatusToStored(
  status: AggregationConnectionStatus,
): AggregationStoredConnectionStatus {
  if (status === "active" || status === "needs_reauth") return "linked";
  if (status === "pending") return "pending";
  if (status === "revoked") return "revoked";
  return "error";
}

export const AGGREGATION_CONSENT_EVENTS = [
  "session_started",
  "linked",
  "revoked",
  "expired",
  "reauth_started",
  "add_scope_fresh_import",
] as const;

export type AggregationConsentEvent =
  (typeof AGGREGATION_CONSENT_EVENTS)[number];

export function isAggregationConsentEvent(
  value: string | null | undefined,
): value is AggregationConsentEvent {
  return (
    typeof value === "string" &&
    (AGGREGATION_CONSENT_EVENTS as readonly string[]).includes(value)
  );
}

export const AGGREGATION_CONSENT_AUDIT_ACTION = "bank.ais_consent";

export const ACCOUNT_AGGREGATION_NOT_CONFIGURED =
  "ACCOUNT_AGGREGATION_NOT_CONFIGURED";

/** Ops paused new Bank verbinden for this AISP. Existing links stay. */
export const ACCOUNT_AGGREGATION_CONNECTS_PAUSED =
  "ACCOUNT_AGGREGATION_CONNECTS_PAUSED";

/** Ops paused Holen / cron for this AISP. Existing bookings stay. */
export const ACCOUNT_AGGREGATION_SYNC_PAUSED =
  "ACCOUNT_AGGREGATION_SYNC_PAUSED";

export function aggregationAutoSyncAllowed(
  surface: AggregationDeploymentSurface,
): boolean {
  return surface === "saas";
}

export function labelAggregationProvider(
  provider: AggregationProviderId,
): string {
  if (provider === "finapi") return "finAPI";
  if (provider === "banksapi") return "BANKSapi";
  if (provider === "tink") return "Tink";
  if (provider === "powens") return "Powens";
  return "Comdirect";
}
