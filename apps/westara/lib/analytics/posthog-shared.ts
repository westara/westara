import { createHash, createHmac } from "node:crypto";

export type PosthogEnv = Record<string, string | undefined>;

/** Default PostHog ingestion host (EU Cloud, Frankfurt). L-67 step 1. */
export const POSTHOG_DEFAULT_HOST = "https://eu.i.posthog.com";
/** Default PostHog private API host (EU Cloud) used for person deletion. */
export const POSTHOG_DEFAULT_API_HOST = "https://eu.posthog.com";

function cleanHost(raw: string | undefined, fallback: string): string {
  const v = raw?.trim();
  return (v && v.length > 0 ? v : fallback).replace(/\/+$/, "");
}

export function resolvePosthogHost(env: PosthogEnv = process.env): string {
  return cleanHost(env.POSTHOG_HOST, POSTHOG_DEFAULT_HOST);
}

export function resolvePosthogApiHost(env: PosthogEnv = process.env): string {
  return cleanHost(env.POSTHOG_API_HOST, POSTHOG_DEFAULT_API_HOST);
}

/** The US ingestion host. EU data must not be sent there (L-67). */
const POSTHOG_US_HOST = "us.i.posthog.com";

/**
 * True when a host points at the US ingestion. The EU host is the default,
 * so a missing env var is safe; an explicit US host is a misconfiguration.
 */
export function isPostthogUsHost(host: string): boolean {
  try {
    return new URL(host).hostname === POSTHOG_US_HOST;
  } catch {
    return host.includes(POSTHOG_US_HOST);
  }
}

/**
 * The salt that makes a distinct id unlinkable. A bare SHA-256 of a UUID is
 * reversible by brute force, so production must not run without it.
 */
export function posthogDistinctIdSalt(env: PosthogEnv = process.env): string {
  const salt = env.POSTHOG_DISTINCT_ID_SALT?.trim();
  if (salt) return salt;
  if (env.NODE_ENV === "production") {
    throw new Error(
      "POSTHOG_DISTINCT_ID_SALT is required in production: an unsalted id can be reversed.",
    );
  }
  return "";
}

/**
 * Pseudonymous distinct_id: never the raw user/household id.
 * HMAC with POSTHOG_DISTINCT_ID_SALT when set, else a namespaced SHA-256.
 */
export function posthogDistinctId(
  kind: "user" | "household",
  id: string,
  env: PosthogEnv = process.env,
): string {
  const input = `westara:${kind}:${id}`;
  const salt = posthogDistinctIdSalt(env);
  const digest = salt
    ? createHmac("sha256", salt).update(input).digest("hex")
    : createHash("sha256").update(input).digest("hex");
  return `${kind === "user" ? "u" : "h"}_${digest.slice(0, 32)}`;
}

/**
 * Allowlisted event properties. Anything else (email, name, IBAN, booking or
 * transaction text, free text, ids) is dropped before leaving the server.
 */
export const POSTHOG_PROPERTY_ALLOWLIST = new Set<string>([
  // onboarding
  "intent",
  "captainFocus",
  "portfolioChoice",
  "portfolioMode",
  "step",
  "durationMs",
  "totalDurationMs",
  "hasPartner",
  "source",
  "exploreFirst",
  "cohort",
  // billing
  "planId",
  "priorPlanId",
  "priorStatus",
  "subscriptionStatus",
  // budget rules
  "suggestionCount",
  "selectedCount",
  "createdCount",
  "updatedCount",
  "appliedCount",
  "grokSuggestionsUsed",
  "sourceTransactionCount",
  "coveragePct",
  "projectedCoveragePct",
]);

/** Enum-like tokens only; rejects spaces, @, digits-runs like IBANs, free text. */
const SAFE_STRING = /^[a-z][a-z0-9_.:-]{0,47}$/i;
const IBAN_LIKE = /[A-Z]{2}\d{2}[A-Z0-9]{8,}/i;

export function sanitizePosthogProperties(
  properties: Record<string, unknown>,
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (!POSTHOG_PROPERTY_ALLOWLIST.has(key)) continue;
    if (value === null) out[key] = null;
    else if (typeof value === "boolean") out[key] = value;
    else if (typeof value === "number" && Number.isFinite(value))
      out[key] = value;
    else if (
      typeof value === "string" &&
      SAFE_STRING.test(value) &&
      !IBAN_LIKE.test(value)
    )
      out[key] = value;
  }
  return out;
}

export type PosthogCapturePayload = {
  api_key: string;
  event: string;
  distinct_id: string;
  properties: Record<string, unknown>;
};

export function buildPosthogCapturePayload(
  apiKey: string,
  event: string,
  properties: Record<string, unknown>,
  env: PosthogEnv = process.env,
): PosthogCapturePayload {
  const userId =
    typeof properties.userId === "string" && properties.userId
      ? properties.userId
      : null;
  const householdId =
    typeof properties.householdId === "string" && properties.householdId
      ? properties.householdId
      : null;
  const distinctId = userId
    ? posthogDistinctId("user", userId, env)
    : householdId
      ? posthogDistinctId("household", householdId, env)
      : "server";
  return {
    api_key: apiKey,
    event,
    distinct_id: distinctId,
    properties: {
      ...sanitizePosthogProperties(properties),
      $lib: "captain-server",
      // No IP and no GeoIP enrichment (L-67 step 5). Server-side capture would
      // otherwise record the Vercel egress IP.
      $ip: null,
      $geoip_disable: true,
      // Person profiles stay ON (no $process_person_profile:false): PostHog can only
      // delete events through a person (persons/bulk_delete + delete_events).
      // https://posthog.com/docs/privacy/data-deletion
      // https://posthog.com/docs/data/anonymous-vs-identified-events
      // No person properties ($set) are ever sent.
    },
  };
}

/** Distinct ids to delete for an account/household removal. */
export function posthogDeletionDistinctIds(
  input: { userId?: string | null; householdIds?: readonly string[] },
  env: PosthogEnv = process.env,
): string[] {
  const ids: string[] = [];
  if (input.userId) ids.push(posthogDistinctId("user", input.userId, env));
  for (const h of input.householdIds ?? []) {
    ids.push(posthogDistinctId("household", h, env));
  }
  return [...new Set(ids)];
}

/**
 * Interpret a persons/bulk_delete response. 202 with an empty
 * `deletion_errors` list is success; entries mean retry.
 */
export function posthogBulkDeleteSucceeded(
  status: number,
  body: unknown,
): boolean {
  if (status < 200 || status >= 300) return false;
  const errors = (body as { deletion_errors?: unknown } | null)
    ?.deletion_errors;
  return !Array.isArray(errors) || errors.length === 0;
}

/** Retry backoff: 1h, 2h, 4h … capped at 7 days. */
export function posthogDeletionBackoffMs(attempts: number): number {
  const hour = 60 * 60 * 1000;
  return Math.min(hour * 2 ** Math.max(0, attempts), 7 * 24 * hour);
}

export const POSTHOG_DELETION_ALERT_ATTEMPTS = 10;
