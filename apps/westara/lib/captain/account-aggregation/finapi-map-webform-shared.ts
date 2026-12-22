/**
 * finAPI Web Form 2.0 accountTypes + duplicate-import detector.
 * Pure — no HTTP, no secrets.
 */

import type { AggregationConnectScope } from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  asRecord,
  asString,
} from "@/lib/captain/account-aggregation/finapi-map-json-shared";

/**
 * Official Web Form 2.0 `accountTypes`. finAPI has no separate
 * insurance / debenture enum — those arrive as MEMBERSHIP or SECURITY
 * when the bank exposes them.
 */
export const FINAPI_WEBFORM_ACCOUNT_TYPES = [
  "CHECKING",
  "SAVINGS",
  "CREDIT_CARD",
  "SECURITY",
  "LOAN",
  "MEMBERSHIP",
  "BAUSPAREN",
] as const;

export type FinapiWebformAccountType =
  (typeof FINAPI_WEBFORM_ACCOUNT_TYPES)[number];

/**
 * One Web Form = one bank-interface cluster.
 * Sending every official type makes finAPI loop “add more from this bank”.
 */
export const FINAPI_WEBFORM_TYPES_BY_SCOPE = {
  cash: ["CHECKING", "SAVINGS"],
  depot: ["SECURITY"],
  card: ["CREDIT_CARD"],
  bausparen: ["BAUSPAREN"],
  loan: ["LOAN"],
  membership: ["MEMBERSHIP"],
} as const satisfies Record<
  AggregationConnectScope,
  readonly FinapiWebformAccountType[]
>;

/**
 * Not sent on import or update. The Web Form chooses XS2A, FinTS, or the scraper
 * for whichever bank the captain picked.
 */
export const FINAPI_WEBFORM_DEEP_INTERFACES = [
  "FINTS_SERVER",
  "WEB_SCRAPER",
] as const;

/** Not sent. Kept so older tests can name the FinTS interface. */
export const FINAPI_WEBFORM_MEMBERSHIP_INTERFACES = ["FINTS_SERVER"] as const;

/** Not sent. The Web Form offers the scraper when the bank uses it for cards. */
export const FINAPI_WEBFORM_ADD_MORE_INTERFACES = [
  "FINTS_SERVER",
  "WEB_SCRAPER",
] as const;

/**
 * Captain Holen headers. IP, User-Agent, and a known device OS are required.
 * A partial set counts as unattended, so send none.
 */
export function finapiSilentRefreshHeaders(input: {
  customerIp?: string | null;
  userAgent?: string | null;
}): Record<string, string> {
  const ip = input.customerIp?.trim();
  const userAgent = input.userAgent?.trim();
  if (!ip || !userAgent) return {};
  const headers = finapiPsuHeaders({ ip, userAgent });
  if (
    !headers["PSU-IP-Address"] ||
    !headers["PSU-User-Agent"] ||
    !headers["PSU-Device-OS"]
  ) {
    return {};
  }
  return headers;
}

/** A stored task is gone. Any other read failure must not start a second update. */
export function finapiUpdateTaskReadIsGone(error: unknown): boolean {
  return error instanceof Error && error.message === "FINAPI_HTTP_404";
}

export type FinapiStoredTaskResume = "resume" | "post" | "keep";

export function finapiStoredTaskResume(input: {
  storedTaskId: string;
  readError: unknown | null;
  taskId: string | null;
}): FinapiStoredTaskResume {
  if (!input.storedTaskId) return "post";
  if (input.readError != null) {
    return finapiUpdateTaskReadIsGone(input.readError) ? "post" : "keep";
  }
  return input.taskId ? "resume" : "keep";
}

/** User-present PSD2 headers. Omitted fields are left off the request. */
export function finapiPsuHeaders(input: {
  ip?: string | null;
  userAgent?: string | null;
}): Record<string, string> {
  const headers: Record<string, string> = {};
  const ip = input.ip?.trim();
  if (ip) headers["PSU-IP-Address"] = ip;
  const userAgent = input.userAgent?.trim().slice(0, 256);
  if (!userAgent) return headers;
  headers["PSU-User-Agent"] = userAgent;
  const deviceOs = finapiPsuDeviceOs(userAgent);
  if (deviceOs) headers["PSU-Device-OS"] = deviceOs;
  return headers;
}

export function finapiPsuDeviceOs(userAgent: string): string | null {
  const ua = userAgent.toLowerCase();
  if (ua.includes("iphone") || ua.includes("ipad")) return "iOS";
  if (ua.includes("android")) return "Android";
  if (ua.includes("mac os") || ua.includes("macintosh")) return "macOS";
  if (ua.includes("windows")) return "Windows";
  if (ua.includes("linux")) return "Linux";
  return null;
}

/** Still-open task or still-importing connection. A URL returns before this. */
export const FINAPI_UPDATE_WAIT_MS = 120_000;

export type FinapiUpdateCall =
  | "renew"
  | "add"
  | "change_pin"
  | "consent_refresh";

export type FinapiBackgroundUpdateBody = {
  importNewAccountsMode: "SKIP" | "CONDITIONAL" | "FORCED";
  accountTypes: FinapiWebformAccountType[] | null;
  allowedInterfaces: readonly ["FINTS_SERVER"] | null;
  manageSavedSettings: readonly "CREDENTIALS"[] | null;
  /** `false` sends false. `"omit"` leaves the key off. Never `true`. */
  importNewAccounts: false | "omit";
};

function finapiUniqueScopes(
  scopes: readonly AggregationConnectScope[] | null | undefined,
): AggregationConnectScope[] {
  const out: AggregationConnectScope[] = [];
  for (const scope of scopes ?? []) {
    if (!scope || out.includes(scope)) continue;
    out.push(scope);
  }
  return out;
}

/**
 * One backgroundUpdate body for every bank.
 * Add is CONDITIONAL. A confirmed second sign-in is FORCED.
 * Renew and a changed PIN are SKIP.
 * allowedInterfaces stays unset so the Web Form picks the interface.
 */
export function finapiBackgroundUpdatePlan(input: {
  call: FinapiUpdateCall;
  scopes?: readonly AggregationConnectScope[] | null;
}): FinapiBackgroundUpdateBody {
  if (input.call === "renew" || input.call === "change_pin") {
    return {
      importNewAccountsMode: "SKIP",
      accountTypes: null,
      allowedInterfaces: null,
      manageSavedSettings: input.call === "change_pin" ? ["CREDENTIALS"] : null,
      importNewAccounts: false,
    };
  }
  if (input.call === "consent_refresh") {
    const scopes = finapiUniqueScopes(input.scopes);
    return {
      importNewAccountsMode: "FORCED",
      accountTypes:
        scopes.length > 0 ? finapiWebformTypesForScopes(scopes) : null,
      allowedInterfaces: null,
      manageSavedSettings: null,
      importNewAccounts: "omit",
    };
  }
  const scopes = finapiUniqueScopes(input.scopes);
  return {
    importNewAccountsMode: "CONDITIONAL",
    accountTypes:
      scopes.length > 0 ? finapiWebformTypesForScopes(scopes) : null,
    allowedInterfaces: null,
    manageSavedSettings: null,
    importNewAccounts: "omit",
  };
}

export function finapiWebformTypesForScope(
  scope: AggregationConnectScope | null | undefined,
): FinapiWebformAccountType[] {
  if (scope && scope in FINAPI_WEBFORM_TYPES_BY_SCOPE) {
    return [...FINAPI_WEBFORM_TYPES_BY_SCOPE[scope]];
  }
  return [...FINAPI_WEBFORM_TYPES_BY_SCOPE.cash];
}

/** Deduped types for a renew that covers every already-linked cluster. */
export function finapiWebformTypesForScopes(
  scopes: readonly AggregationConnectScope[] | null | undefined,
): FinapiWebformAccountType[] {
  if (!scopes || scopes.length === 0) {
    return finapiWebformTypesForScope("cash");
  }
  const seen = new Set<FinapiWebformAccountType>();
  const out: FinapiWebformAccountType[] = [];
  for (const scope of scopes) {
    for (const type of finapiWebformTypesForScope(scope)) {
      if (seen.has(type)) continue;
      seen.add(type);
      out.push(type);
    }
  }
  return out.length > 0 ? out : finapiWebformTypesForScope("cash");
}

/**
 * Web Form 2.0 `accountTypes` for an update.
 * Add-more uses `connectScope`. Renew uses `connectScopes` so SECURITY stays
 * in the consent cover — never cash-only because the singular field is unset.
 */
export function finapiUpdateSessionAccountTypes(input: {
  connectScope?: AggregationConnectScope | null;
  connectScopes?: readonly AggregationConnectScope[] | null;
}): FinapiWebformAccountType[] | null {
  if (input.connectScopes && input.connectScopes.length > 1) {
    return finapiWebformTypesForScopes(input.connectScopes);
  }
  if (input.connectScope) {
    return finapiWebformTypesForScope(input.connectScope);
  }
  if (input.connectScopes && input.connectScopes.length > 0) {
    return finapiWebformTypesForScopes(input.connectScopes);
  }
  return null;
}

function finapiErrorText(value: unknown): string {
  return (asString(value) ?? "").toLowerCase();
}

function finapiMentionsExistingBankConnection(message: string): boolean {
  return (
    message.includes("bankconnection") || message.includes("bank connection")
  );
}

function finapiPathIsConnectionUpdate(
  path: string | null | undefined,
): boolean {
  const value = (path ?? "").toLowerCase();
  return (
    value.includes("backgroundupdate") || value.includes("bankconnectionupdate")
  );
}

function finapiErrorIsDuplicateBankConnection(
  code: string,
  message: string,
): boolean {
  const normalized = code.toUpperCase();
  if (
    normalized === "BANK_CONNECTION_EXISTS" ||
    normalized === "DUPLICATE_BANK_CONNECTION"
  ) {
    return true;
  }
  if (normalized === "ENTITY_EXISTS") {
    return finapiMentionsExistingBankConnection(message);
  }
  return (
    finapiMentionsExistingBankConnection(message) &&
    message.includes("already exists")
  );
}

/**
 * Second *import* of the same bank + credentials.
 * Add leftover types on the existing login — do not start another import.
 * Do not treat generic ENTITY_EXISTS (or a backgroundUpdate miss) as this.
 */
export function isFinapiDuplicateBankConnection(
  payload: unknown,
  status: number,
  path?: string | null,
): boolean {
  if (status !== 409 && status !== 422 && status !== 400) return false;
  if (finapiPathIsConnectionUpdate(path)) return false;
  const root = asRecord(payload);
  const errors = Array.isArray(root?.errors) ? root.errors : [];
  const entries: Array<{ code: string; message: string }> = [
    {
      code: asString(root?.code) ?? "",
      message: finapiErrorText(root?.message),
    },
  ];
  for (const raw of errors) {
    const rec = asRecord(raw);
    if (!rec) continue;
    entries.push({
      code: asString(rec.code) ?? "",
      message: finapiErrorText(rec.message),
    });
  }
  return entries.some((entry) =>
    finapiErrorIsDuplicateBankConnection(entry.code, entry.message),
  );
}

export const FINAPI_BANK_CONNECTION_EXISTS = "FINAPI_BANK_CONNECTION_EXISTS";
