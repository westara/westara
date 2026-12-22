/**
 * Auth JSON body transport vs domain separation.
 *
 * Client auth forms post domain fields + optional transport fields
 * (e.g. `turnstileToken`). Domain schemas use Zod `.strict()` and must not
 * see transport keys — otherwise production (Turnstile on) returns
 * "Invalid request" after a valid form submit.
 *
 * Always parse with {@link parseAuthDomainBody} (or split first) before
 * domain schema validation. Do not `schema.parse(await request.json())`
 * when the client may attach transport fields.
 */

import { z } from "zod";

/**
 * Keys allowed on auth JSON bodies that are never domain fields.
 * Add new transport-only fields here and they are stripped automatically.
 */
export const AUTH_TRANSPORT_BODY_KEYS = [
  "turnstileToken",
  "householdInviteToken",
] as const;

export type AuthTransportBodyKey = (typeof AUTH_TRANSPORT_BODY_KEYS)[number];

/** Matches Cloudflare siteverify practical max (see `lib/auth/turnstile.ts`). */
export const TURNSTILE_TOKEN_MAX_LENGTH = 2048;

/** 32-byte hex household invite token (`createHouseholdInvite`). */
export const HOUSEHOLD_INVITE_TOKEN_MAX_LENGTH = 64;

const transportKeySet = new Set<string>(AUTH_TRANSPORT_BODY_KEYS);

export type SplitAuthRequestBodyResult =
  | {
      ok: true;
      domain: Record<string, unknown>;
      turnstileToken: string | undefined;
      householdInviteToken: string | undefined;
    }
  | { ok: false; reason: "not_object" };

/**
 * Split a JSON body into domain fields + transport tokens.
 * Transport keys are never left on `domain`.
 */
export function splitAuthRequestBody(raw: unknown): SplitAuthRequestBodyResult {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "not_object" };
  }

  const source = raw as Record<string, unknown>;
  const domain: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(source)) {
    if (transportKeySet.has(key)) continue;
    domain[key] = value;
  }

  const rawToken = source.turnstileToken;
  const turnstileToken = typeof rawToken === "string" ? rawToken : undefined;
  const rawInvite = source.householdInviteToken;
  const householdInviteToken =
    typeof rawInvite === "string" ? rawInvite : undefined;

  return { ok: true, domain, turnstileToken, householdInviteToken };
}

export type ParseAuthDomainBodyResult<T> =
  | {
      ok: true;
      data: T;
      turnstileToken: string | undefined;
      householdInviteToken: string | undefined;
    }
  | {
      ok: false;
      reason: "not_object" | "validation";
      error?: z.ZodError;
    };

/**
 * Strip auth transport fields, then parse with a domain schema (usually `.strict()`).
 */
export function parseAuthDomainBody<T>(
  schema: z.ZodType<T>,
  raw: unknown,
): ParseAuthDomainBodyResult<T> {
  const split = splitAuthRequestBody(raw);
  if (!split.ok) {
    return { ok: false, reason: "not_object" };
  }

  const parsed = schema.safeParse(split.domain);
  if (!parsed.success) {
    return { ok: false, reason: "validation", error: parsed.error };
  }

  return {
    ok: true,
    data: parsed.data,
    turnstileToken: split.turnstileToken,
    householdInviteToken: split.householdInviteToken,
  };
}

/**
 * Extend a domain object schema with optional transport fields for wire docs/tests.
 * Prefer {@link parseAuthDomainBody} in handlers so domain schemas stay pure.
 */
export function withAuthTransportFields<T extends z.ZodRawShape>(
  domainSchema: z.ZodObject<T>,
) {
  return domainSchema
    .extend({
      turnstileToken: z.string().max(TURNSTILE_TOKEN_MAX_LENGTH).optional(),
      householdInviteToken: z
        .string()
        .max(HOUSEHOLD_INVITE_TOKEN_MAX_LENGTH)
        .optional(),
    })
    .strict();
}
