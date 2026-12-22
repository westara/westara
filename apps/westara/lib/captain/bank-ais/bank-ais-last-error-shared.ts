/**
 * Persistable lastError stamps for one bank login.
 * Pipe-joined. Display chrome hides every stamp in this file.
 */

import {
  type AggregationAccountKind,
  type AggregationConnectScope,
  aggregationConnectScopeFromRemoteKind,
  parseAggregationConnectScope,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";

/**
 * In-flight leftover cluster on this login (`bankais.add_scope:card`).
 * Persistable, not a consent failure — never show the raw code.
 */
export const BANK_AIS_ADD_SCOPE_PENDING_PREFIX = "bankais.add_scope:";

/** SQL `LIKE` for Ops scans — leftover type on a still-linked Giro login. */
export const BANK_AIS_ADD_SCOPE_PENDING_LIKE = `${BANK_AIS_ADD_SCOPE_PENDING_PREFIX}%`;

export function bankAisAddScopePendingMarker(
  scope: AggregationConnectScope,
): string {
  return `${BANK_AIS_ADD_SCOPE_PENDING_PREFIX}${scope}`;
}

export const BANK_AIS_LAST_ERROR_PART = "|";

export function bankAisLastErrorParts(
  lastError: string | null | undefined,
): string[] {
  return (lastError ?? "")
    .split(BANK_AIS_LAST_ERROR_PART)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function parseBankAisAddScopesPending(
  lastError: string | null | undefined,
): AggregationConnectScope[] {
  const out: AggregationConnectScope[] = [];
  for (const part of bankAisLastErrorParts(lastError)) {
    if (!part.startsWith(BANK_AIS_ADD_SCOPE_PENDING_PREFIX)) continue;
    const scope = parseAggregationConnectScope(
      part.slice(BANK_AIS_ADD_SCOPE_PENDING_PREFIX.length).split(":")[0] ?? "",
    );
    if (scope && !out.includes(scope)) out.push(scope);
  }
  return out;
}

export function parseBankAisAddScopePending(
  lastError: string | null | undefined,
): AggregationConnectScope | null {
  return parseBankAisAddScopesPending(lastError)[0] ?? null;
}

export function bankAisIsAddScopePendingMarker(
  lastError: string | null | undefined,
): boolean {
  return parseBankAisAddScopePending(lastError) != null;
}

/**
 * This login was asked for the cluster and the bank did not return it
 * (`bankais.scope_absent:membership`). One attempt, then the button stays off.
 */
export const BANK_AIS_SCOPE_ABSENT_PREFIX = "bankais.scope_absent:";

export function bankAisScopeAbsentMarker(
  scope: AggregationConnectScope,
  on: Date = new Date(),
): string {
  const day = on.toISOString().slice(0, 10);
  return `${BANK_AIS_SCOPE_ABSENT_PREFIX}${scope}:${day}`;
}

export function parseBankAisScopesAbsent(
  lastError: string | null | undefined,
): AggregationConnectScope[] {
  const out: AggregationConnectScope[] = [];
  for (const part of bankAisLastErrorParts(lastError)) {
    if (!part.startsWith(BANK_AIS_SCOPE_ABSENT_PREFIX)) continue;
    const scope = parseAggregationConnectScope(
      part.slice(BANK_AIS_SCOPE_ABSENT_PREFIX.length).split(":")[0] ?? "",
    );
    if (scope && !out.includes(scope)) out.push(scope);
  }
  return out;
}

export function parseBankAisScopeAbsent(
  lastError: string | null | undefined,
): AggregationConnectScope | null {
  return parseBankAisScopesAbsent(lastError)[0] ?? null;
}

function bankAisAbsentMarkerParts(
  lastError: string | null | undefined,
): string[] {
  return bankAisLastErrorParts(lastError).filter((part) =>
    part.startsWith(BANK_AIS_SCOPE_ABSENT_PREFIX),
  );
}

/** Pending adds beside any scopes the bank already refused. */
export function bankAisLastErrorWithPendingAdds(
  lastError: string | null | undefined,
  scopes: readonly AggregationConnectScope[],
): string {
  const markers = scopes.map((scope) => bankAisAddScopePendingMarker(scope));
  return [...markers, ...bankAisAbsentMarkerParts(lastError)].join(
    BANK_AIS_LAST_ERROR_PART,
  );
}

export function bankAisLastErrorWithPendingAdd(
  lastError: string | null | undefined,
  scope: AggregationConnectScope,
): string {
  return bankAisLastErrorWithPendingAdds(lastError, [scope]);
}

/** Remember another refused cluster without dropping the ones already stored. */
export function bankAisLastErrorWithScopeAbsent(
  lastError: string | null | undefined,
  scope: AggregationConnectScope,
  on: Date = new Date(),
): string {
  const kept = bankAisAbsentMarkerParts(lastError).filter((part) => {
    const stored = parseAggregationConnectScope(
      part.slice(BANK_AIS_SCOPE_ABSENT_PREFIX.length).split(":")[0] ?? "",
    );
    return stored !== scope;
  });
  const keptOther = bankAisLastErrorParts(lastError).filter(
    (part) =>
      part.startsWith(BANK_AIS_ADD_PLAN_PREFIX) ||
      part.startsWith(BANK_AIS_ADD_FORM_PREFIX) ||
      part.startsWith(BANK_AIS_DOWNLOAD_FAILED_PREFIX),
  );
  return [...keptOther, ...kept, bankAisScopeAbsentMarker(scope, on)].join(
    BANK_AIS_LAST_ERROR_PART,
  );
}

/** Drop a finished pending stamp. Absent clusters on the same row stay. */
export function bankAisLastErrorWithoutPendingScopes(
  lastError: string | null | undefined,
  scopes: readonly AggregationConnectScope[],
): string | null {
  const drop = new Set(scopes);
  const parts = bankAisLastErrorParts(lastError).filter((part) => {
    if (!part.startsWith(BANK_AIS_ADD_SCOPE_PENDING_PREFIX)) return true;
    const scope = parseAggregationConnectScope(
      part.slice(BANK_AIS_ADD_SCOPE_PENDING_PREFIX.length).split(":")[0] ?? "",
    );
    return scope == null || !drop.has(scope);
  });
  return parts.length > 0 ? parts.join(BANK_AIS_LAST_ERROR_PART) : null;
}

export function bankAisIsScopeAbsentMarker(
  lastError: string | null | undefined,
): boolean {
  return parseBankAisScopeAbsent(lastError) != null;
}

/** Clusters this login was asked for and the bank did not include. */
export function bankAisScopesNotOnLogin(
  rows: readonly { lastError?: string | null }[],
): AggregationConnectScope[] {
  const out: AggregationConnectScope[] = [];
  for (const row of rows) {
    for (const scope of parseBankAisScopesAbsent(row.lastError)) {
      if (!out.includes(scope)) out.push(scope);
    }
  }
  return out;
}

/**
 * A same-login update with no form only counts when the type arrived.
 * Silence is not a final no — the captain can open the PIN form again.
 * A finished web form that still lacks the type is `absent`.
 */
export function bankAisAddScopeSilentResult(input: {
  requested: AggregationConnectScope;
  linked: boolean;
}): "linked" | "needs_sign_in" {
  if (input.linked) return "linked";
  return "needs_sign_in";
}

export function bankAisAddScopeAfterUserForm(input: {
  requested: AggregationConnectScope;
  linked: boolean;
}): "linked" | "absent" {
  if (input.linked) return "linked";
  return "absent";
}

/**
 * Task finished with no web form.
 * A missing type on an open interface is not proof the bank lacks it.
 * VR FinTS-only is a finished ask.
 */
export type BankAisRemoveScopesRefusal =
  | "busy"
  | "last_type"
  | "last_account"
  | "unsupported";

export type BankAisRemoveScopeTarget = {
  connectionId: string;
  externalId: string | null;
  scope: AggregationConnectScope;
};

/**
 * Which linked remotes a remove-scopes call may delete.
 * Last remaining Westara type, or last remaining vendor account, is Trennen.
 */
export function planBankAisRemoveScopes(input: {
  ready: boolean;
  categorizationPending: boolean;
  live: readonly {
    id: string;
    remoteKind?: AggregationAccountKind | null;
    providerAccountId?: string | null;
  }[];
  vendorAccountIds: readonly string[];
  scopes: readonly AggregationConnectScope[];
}): {
  refusal: BankAisRemoveScopesRefusal | null;
  targets: BankAisRemoveScopeTarget[];
} {
  if (!input.ready || input.categorizationPending) {
    return { refusal: "busy", targets: [] };
  }
  const wanted = new Set(input.scopes);
  const targets: BankAisRemoveScopeTarget[] = [];
  const linkedScopes = new Set<AggregationConnectScope>();
  for (const row of input.live) {
    const scope = aggregationConnectScopeFromRemoteKind(row.remoteKind);
    if (!scope) continue;
    linkedScopes.add(scope);
    if (!wanted.has(scope)) continue;
    const externalId = row.providerAccountId?.trim() || null;
    targets.push({ connectionId: row.id, externalId, scope });
  }
  if (
    linkedScopes.size > 0 &&
    [...linkedScopes].every((scope) => wanted.has(scope))
  ) {
    return { refusal: "last_type", targets: [] };
  }
  const vendorIds = [
    ...new Set(input.vendorAccountIds.map((id) => id.trim()).filter(Boolean)),
  ];
  const selectedVendorIds = [
    ...new Set(
      targets
        .map((target) => target.externalId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  if (
    vendorIds.length > 0 &&
    selectedVendorIds.length === vendorIds.length &&
    vendorIds.every((id) => selectedVendorIds.includes(id))
  ) {
    return { refusal: "last_account", targets: [] };
  }
  return { refusal: null, targets };
}

/** deleted and already-gone revoke the local row. Anything else leaves it. */
export function bankAisRemoveScopeRowRevoked(
  outcome: "deleted" | "gone" | "busy" | "failed" | "unsupported",
): boolean {
  return outcome === "deleted" || outcome === "gone";
}

export function bankAisAddScopeFinishedWithoutForm(input: {
  linked: boolean;
  ready: boolean;
}): "linked" | "still_importing" | "consent_cannot_add" {
  if (!input.ready) return "still_importing";
  if (input.linked) return "linked";
  return "consent_cannot_add";
}

/** Second VR add leg still to run (`bankais.add_plan:depot,loan`). */
export const BANK_AIS_ADD_PLAN_PREFIX = "bankais.add_plan:";

export function bankAisAddPlanMarker(
  scopes: readonly AggregationConnectScope[],
): string {
  return `${BANK_AIS_ADD_PLAN_PREFIX}${scopes.join(",")}`;
}

export function parseBankAisAddPlan(
  lastError: string | null | undefined,
): AggregationConnectScope[] {
  const out: AggregationConnectScope[] = [];
  for (const part of bankAisLastErrorParts(lastError)) {
    if (!part.startsWith(BANK_AIS_ADD_PLAN_PREFIX)) continue;
    if (part.slice(BANK_AIS_ADD_PLAN_PREFIX.length).startsWith("running")) {
      continue;
    }
    for (const raw of part.slice(BANK_AIS_ADD_PLAN_PREFIX.length).split(",")) {
      const scope = parseAggregationConnectScope(raw);
      if (scope && !out.includes(scope)) out.push(scope);
    }
  }
  return out;
}

export function bankAisAddPlanIsRunning(
  lastError: string | null | undefined,
): boolean {
  return bankAisLastErrorParts(lastError).some((part) =>
    part.startsWith(`${BANK_AIS_ADD_PLAN_PREFIX}running`),
  );
}

export function bankAisLastErrorWithAddPlan(
  lastError: string | null | undefined,
  scopes: readonly AggregationConnectScope[],
): string {
  const kept = bankAisLastErrorParts(lastError).filter(
    (part) => !part.startsWith(BANK_AIS_ADD_PLAN_PREFIX),
  );
  return [...kept, bankAisAddPlanMarker(scopes)].join(BANK_AIS_LAST_ERROR_PART);
}

export function bankAisLastErrorWithAddPlanRunning(
  lastError: string | null | undefined,
  scopes: readonly AggregationConnectScope[],
): string {
  const kept = bankAisLastErrorParts(lastError).filter(
    (part) => !part.startsWith(BANK_AIS_ADD_PLAN_PREFIX),
  );
  return [
    ...kept,
    `${BANK_AIS_ADD_PLAN_PREFIX}running:${scopes.join(",")}`,
  ].join(BANK_AIS_LAST_ERROR_PART);
}

export function bankAisLastErrorWithoutAddPlan(
  lastError: string | null | undefined,
): string | null {
  const kept = bankAisLastErrorParts(lastError).filter(
    (part) => !part.startsWith(BANK_AIS_ADD_PLAN_PREFIX),
  );
  return kept.length > 0 ? kept.join(BANK_AIS_LAST_ERROR_PART) : null;
}

const BANK_AIS_ADD_FORM_PREFIX = "bankais.add_form:";

export function bankAisAddFormMarker(url: string): string {
  return `${BANK_AIS_ADD_FORM_PREFIX}${encodeURIComponent(url)}`;
}

export function parseBankAisAddForm(
  lastError: string | null | undefined,
): string | null {
  for (const part of bankAisLastErrorParts(lastError)) {
    if (!part.startsWith(BANK_AIS_ADD_FORM_PREFIX)) continue;
    try {
      const url = decodeURIComponent(
        part.slice(BANK_AIS_ADD_FORM_PREFIX.length),
      );
      return url.startsWith("https://") ? url : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function bankAisLastErrorWithAddForm(
  lastError: string | null | undefined,
  url: string,
): string {
  const kept = bankAisLastErrorParts(lastError).filter(
    (part) => !part.startsWith(BANK_AIS_ADD_FORM_PREFIX),
  );
  return [...kept, bankAisAddFormMarker(url)].join(BANK_AIS_LAST_ERROR_PART);
}

export function bankAisLastErrorWithoutAddForm(
  lastError: string | null | undefined,
): string | null {
  const kept = bankAisLastErrorParts(lastError).filter(
    (part) => !part.startsWith(BANK_AIS_ADD_FORM_PREFIX),
  );
  return kept.length > 0 ? kept.join(BANK_AIS_LAST_ERROR_PART) : null;
}

const BANK_AIS_DOWNLOAD_FAILED_PREFIX = "bankais.download_failed:";

/** Holen stopped because the bank asked for a sign-in. Hidden from error chrome. */
export const BANK_AIS_SIGN_IN_MARKER = "bankais.sign_in";

export function bankAisIsSignInMarker(
  lastError: string | null | undefined,
): boolean {
  return bankAisLastErrorParts(lastError).some(
    (part) => part === BANK_AIS_SIGN_IN_MARKER,
  );
}

/** Set or clear the sign-in note. Other markers on the same row stay. */
export function bankAisLastErrorWithSignIn(
  lastError: string | null | undefined,
  bankSignIn: boolean,
): string | null {
  const parts = bankAisLastErrorParts(lastError).filter(
    (part) => part !== BANK_AIS_SIGN_IN_MARKER,
  );
  if (bankSignIn) parts.push(BANK_AIS_SIGN_IN_MARKER);
  return parts.length > 0 ? parts.join(BANK_AIS_LAST_ERROR_PART) : null;
}

export function bankAisDownloadFailedMarker(externalId: string): string {
  return `${BANK_AIS_DOWNLOAD_FAILED_PREFIX}${externalId.trim()}`;
}

export function bankAisIsDownloadFailedMarker(
  lastError: string | null | undefined,
): boolean {
  return bankAisLastErrorParts(lastError).some((part) =>
    part.startsWith(BANK_AIS_DOWNLOAD_FAILED_PREFIX),
  );
}

/** Holen may clear a fetch note. A refused account type on this row stays. */
export function bankAisLastErrorKeepingScopeAbsent(
  previous: string | null | undefined,
  next: string | null | undefined,
): string | null {
  const absent = bankAisAbsentMarkerParts(previous);
  const nextParts = bankAisLastErrorParts(next).filter(
    (part) => !part.startsWith(BANK_AIS_SCOPE_ABSENT_PREFIX),
  );
  const parts = [...nextParts, ...absent];
  return parts.length > 0 ? parts.join(BANK_AIS_LAST_ERROR_PART) : null;
}

/** Empty cash Holen keeps a download-failed marker. Rows clear it. Absent stays. */
export function bankAisCashHolenLastError(input: {
  previous: string | null | undefined;
  fetchedRowCount: number;
}): string | null {
  const download =
    input.fetchedRowCount === 0
      ? bankAisLastErrorParts(input.previous).filter((part) =>
          part.startsWith(BANK_AIS_DOWNLOAD_FAILED_PREFIX),
        )
      : [];
  return bankAisLastErrorKeepingScopeAbsent(
    input.previous,
    download.join(BANK_AIS_LAST_ERROR_PART),
  );
}

/** Skip markers and empty lastError can hold the add-scope pending stamp. */
export function bankAisLastErrorCanHoldAddScopePending(
  lastError: string | null | undefined,
): boolean {
  const trimmed = lastError?.trim() ?? "";
  if (!trimmed) return true;
  const parts = bankAisLastErrorParts(trimmed);
  if (parts.length === 0) return true;
  return parts.every(
    (part) =>
      part.startsWith(BANK_AIS_ADD_SCOPE_PENDING_PREFIX) ||
      part.startsWith(BANK_AIS_SCOPE_ABSENT_PREFIX),
  );
}

/**
 * A live login never starts a second import for a leftover type.
 * Empty or unknown interfaces are not a reason to open bankConnectionImport.
 */
export function bankAisAddScopeShouldSkipSameLoginUpdate(_input: {
  requested: AggregationConnectScope;
  loginIsPaymentInterfaceOnly: boolean | null;
  sameLoginUpdateAlreadyTried: boolean;
}): boolean {
  return false;
}
